//! HTTP/WebSocket adapter with bounded delivery, independent of Tauri.
use crate::{
    companion::CompanionService,
    error::{ApiError, ApiResult},
};
use axum::{
    body::{to_bytes, Body},
    extract::{
        ws::{CloseFrame, Message, WebSocket},
        WebSocketUpgrade,
    },
    http::{HeaderMap, HeaderValue, Method, Request, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use serde_json::Value;
use std::{collections::BTreeMap, sync::Arc, time::Duration};
use tokio::sync::{broadcast, watch, Semaphore};

pub struct ApiRequest {
    pub method: String,
    pub path: String,
    pub query: BTreeMap<String, String>,
    pub headers: HeaderMap,
    pub body: Vec<u8>,
    pub upload_filename: Option<String>,
}
impl ApiRequest {
    pub fn json(&self) -> ApiResult<Value> {
        if self.body.is_empty() {
            return Ok(serde_json::json!({}));
        }
        serde_json::from_slice(&self.body).map_err(|_| ApiError::new(422, "Invalid JSON payload"))
    }
}
pub struct ApiResponse {
    pub status: u16,
    pub body: Vec<u8>,
    pub headers: Vec<(String, String)>,
}
impl ApiResponse {
    pub fn json(value: Value) -> Self {
        Self::bytes(
            200,
            serde_json::to_vec(&value).expect("JSON wire value"),
            "application/json",
        )
    }
    pub fn bytes(status: u16, body: Vec<u8>, content_type: &str) -> Self {
        Self {
            status,
            body,
            headers: vec![("content-type".into(), content_type.into())],
        }
    }
    pub fn header(mut self, key: &str, value: impl Into<String>) -> Self {
        self.headers.push((key.into(), value.into()));
        self
    }
}
impl IntoResponse for ApiResponse {
    fn into_response(self) -> Response {
        let mut response = Response::builder().status(self.status);
        for (key, value) in self.headers {
            response = response.header(key, value);
        }
        response
            .body(Body::from(self.body))
            .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
    }
}
pub trait Backend: Send + Sync + 'static {
    fn request(&self, request: ApiRequest) -> ApiResult<ApiResponse>;
    fn telemetry(&self) -> watch::Receiver<Option<Arc<Value>>>;
    fn overlay(&self) -> broadcast::Receiver<Value>;
    fn initial_overlay(&self) -> Value;
    fn initial_overlay_events(&self) -> Vec<Value> {
        vec![self.initial_overlay()]
    }
    fn client_delta(&self, channel: &str, delta: i64);
    fn companion_usb_enabled(&self) -> bool {
        self.companion_enabled()
    }
    fn companion_enabled(&self) -> bool {
        true
    }
}
fn base_router(backend: Arc<dyn Backend>) -> Router {
    // Capture the server-owned backend separately from request extractors. This
    // also keeps its data root out of CodeQL's all-handler-parameters source model.
    let json_backend = backend.clone();
    let binary_backend = backend.clone();
    let overlay_backend = backend.clone();
    let permits = Arc::new(Semaphore::new(MAX_LOCAL_WS_CONNECTIONS));
    let (jp, bp) = (permits.clone(), permits.clone());
    Router::new()
        .route(
            "/ws/telemetry",
            get(move |h, u| ws_start(json_backend.clone(), h, u, "json", jp.clone())),
        )
        .route(
            "/ws/telemetry/binary",
            get(move |h, u| ws_start(binary_backend.clone(), h, u, "binary", bp.clone())),
        )
        .route(
            "/ws/overlay",
            get(move |h, u| ws_overlay(overlay_backend.clone(), h, u, permits.clone())),
        )
        .fallback(move |request| http_request(backend.clone(), request))
}

async fn desktop_companion_guard(request: Request<Body>, next: Next) -> Response {
    // Decode percent-encoding so /%63ompanion/... cannot bypass desktop isolation.
    match percent_encoding::percent_decode_str(request.uri().path()).decode_utf8() {
        Err(_) => ApiError::new(400, "Invalid request path").into_response(),
        Ok(p) if p == "/companion" || p.starts_with("/companion/") => {
            StatusCode::NOT_FOUND.into_response()
        }
        Ok(_) => next.run(request).await,
    }
}

pub fn router(backend: Arc<dyn Backend>) -> Router {
    base_router(backend)
        .layer(middleware::from_fn(origin_security))
        .layer(middleware::from_fn(security_headers))
}

/// The desktop listener carries controls. Companion assets are served by its own listeners.
pub fn desktop_router(backend: Arc<dyn Backend>) -> Router {
    base_router(backend)
        .layer(middleware::from_fn(desktop_companion_guard))
        .layer(middleware::from_fn(origin_security))
        .layer(middleware::from_fn(security_headers))
}

/// The LAN listener deliberately exposes only the Companion's data path.
/// The normal loopback router also contains host controls and administrative APIs.
pub fn lan_router(backend: Arc<dyn Backend>, companion: Arc<CompanionService>) -> Router {
    let ws_backend = backend.clone();
    let ws_companion = companion.clone();
    let p = Arc::new(Semaphore::new(MAX_LAN_WS_CONNECTIONS));
    Router::new()
        .route(
            "/ws/telemetry",
            get(move |h, u| lan_ws(ws_backend.clone(), ws_companion.clone(), h, u, p.clone())),
        )
        .fallback(move |request| lan_http(backend.clone(), companion.clone(), request))
        .layer(middleware::from_fn(security_headers))
}

/// ADB places the Android port on this dedicated loopback-only server.
pub fn usb_companion_router(backend: Arc<dyn Backend>, companion: Arc<CompanionService>) -> Router {
    let jp = Arc::new(Semaphore::new(MAX_LAN_WS_CONNECTIONS));
    let (jb, jc, bp) = (backend.clone(), companion.clone(), jp.clone());
    let (bb, bc) = (backend.clone(), companion.clone());
    Router::new()
        .route(
            "/ws/telemetry",
            get(move |h, u| usb_ws(jb.clone(), jc.clone(), h, u, "json", jp.clone())),
        )
        .route(
            "/ws/telemetry/binary",
            get(move |h, u| usb_ws(bb.clone(), bc.clone(), h, u, "binary", bp.clone())),
        )
        .fallback(move |request: Request<Body>| {
            let backend = backend.clone();
            let companion = companion.clone();
            async move {
                if !backend.companion_usb_enabled() || companion.get_usb_port().is_none() {
                    return StatusCode::FORBIDDEN.into_response();
                }
                let path = request.uri().path();
                if path == "/api/companion/pair" || !lan_allowed_http(request.method(), path) {
                    return StatusCode::NOT_FOUND.into_response();
                }
                let max_body = if request.method() == Method::POST {
                    MAX_LAN_COMMAND_BODY_BYTES
                } else {
                    0
                };
                match enforce_lan_body_limit(request, max_body).await {
                    Ok(request) => http_request(backend, request).await,
                    Err(response) => response,
                }
            }
        })
        .layer(middleware::from_fn(origin_security))
        .layer(middleware::from_fn(security_headers))
}

async fn usb_ws(
    backend: Arc<dyn Backend>,
    companion: Arc<CompanionService>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
    channel: &'static str,
    permits: Arc<Semaphore>,
) -> Response {
    let mut shutdown = companion.subscribe_transport(true);
    // Reject cross-site WebSocket upgrades (CSWSH) on the unauthenticated USB loopback listener.
    if !request_origin_allowed(&headers)
        || !backend.companion_usb_enabled()
        || companion.get_usb_port().is_none()
    {
        return StatusCode::FORBIDDEN.into_response();
    }
    upgrade_ws(upgrade, &permits, move |socket| async move {
        tokio::select! {
            biased;
            _ = shutdown.changed() => {},
            _ = socket_loop(socket, backend.clone(), channel) => {},
        }
    })
}

fn lan_host_and_origin_allowed(headers: &HeaderMap, companion: &CompanionService) -> bool {
    let Ok(Some(host)) = single_header(headers, "host") else {
        return false;
    };
    let Ok(address) = host.parse::<std::net::SocketAddr>() else {
        return false;
    };
    if Some(address.port()) != companion.get_lan_port() {
        return false;
    }
    let std::net::IpAddr::V4(ip) = address.ip() else {
        return false;
    };
    if !ip.is_loopback() && !CompanionService::detect_lan_ips().contains(&ip.to_string()) {
        return false;
    }
    single_header(headers, "origin").is_ok_and(|o| o.is_none_or(|o| o == format!("http://{host}")))
}

fn lan_session(headers: &HeaderMap, companion: &CompanionService) -> Option<String> {
    headers
        .get_all("cookie")
        .iter()
        .filter_map(|header| header.to_str().ok())
        .flat_map(|header| header.split(';'))
        .filter_map(|part| part.trim().strip_prefix("companion_session="))
        .find_map(|token| companion.authenticate_session(token))
}

fn lan_allowed_http(method: &Method, path: &str) -> bool {
    let Ok(decoded) = percent_encoding::percent_decode_str(path).decode_utf8() else {
        return false;
    };
    // Reject traversal dot-segments, backslashes, and control/NUL bytes across decoded LAN paths.
    if decoded.contains('\\')
        || decoded.bytes().any(|b| b < 0x20 || b == 0x7f)
        || decoded
            .split('/')
            .any(|segment| segment == "." || segment == "..")
    {
        return false;
    }
    // Match API routes on raw canonical path so allowlist and auth/body checks never diverge.
    match (method, path) {
        (&Method::POST, "/api/companion/pair")
        | (
            &Method::GET,
            "/api/companion/workflow" | "/api/companion/preferences" | "/api/languages",
        )
        | (&Method::POST, "/api/companion/commands") => true,
        (&Method::GET, _) => {
            decoded.starts_with("/companion/")
                || decoded.starts_with("/assets/")
                || path
                    .strip_prefix("/api/languages/")
                    .is_some_and(|locale| !locale.is_empty() && !locale.contains('/'))
        }
        _ => false,
    }
}

async fn security_headers(request: Request<Body>, next: Next) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    // Defense-in-depth: Enforce MIME-type sniffing protection, prevent clickjacking via iframe,
    // and restrict referrer leakage on all HTTP responses.
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("SAMEORIGIN"));
    headers.insert(
        "referrer-policy",
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    response
}

const MAX_LAN_PAIR_BODY_BYTES: usize = 8 * 1024;
const MAX_LAN_COMMAND_BODY_BYTES: usize = 64 * 1024;
pub const MAX_WS_INCOMING_BYTES: usize = 4 * 1024;
pub const MAX_LAN_WS_CONNECTIONS: usize = 16;
pub const MAX_LOCAL_WS_CONNECTIONS: usize = 32;

fn single_header<'a>(headers: &'a HeaderMap, name: &str) -> Result<Option<&'a str>, ()> {
    let mut values = headers.get_all(name).iter();
    match (values.next(), values.next()) {
        (None, _) => Ok(None),
        (Some(first), None) => first.to_str().map(Some).map_err(|_| ()),
        (Some(_), Some(_)) => Err(()),
    }
}

fn upgrade_ws<F, Fut>(upgrade: WebSocketUpgrade, permits: &Arc<Semaphore>, on_open: F) -> Response
where
    F: FnOnce(WebSocket) -> Fut + Send + 'static,
    Fut: std::future::Future<Output = ()> + Send + 'static,
{
    let Ok(permit) = permits.clone().try_acquire_owned() else {
        return StatusCode::TOO_MANY_REQUESTS.into_response();
    };
    // Cap inbound frames on push-only streams to mitigate 64 MiB default WS memory DoS.
    upgrade
        .max_message_size(MAX_WS_INCOMING_BYTES)
        .max_frame_size(MAX_WS_INCOMING_BYTES)
        .on_upgrade(move |socket| async move {
            let _permit = permit;
            on_open(socket).await;
        })
}

// Cap LAN request bodies before http_request buffers up to 64 MiB (prevents LAN memory DoS).
async fn enforce_lan_body_limit(
    request: Request<Body>,
    max_bytes: usize,
) -> Result<Request<Body>, Response> {
    let too_large = request
        .headers()
        .get(axum::http::header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<usize>().ok())
        .is_some_and(|len| len > max_bytes);
    if too_large {
        return Err(ApiError::new(413, "Request body too large").into_response());
    }
    let (parts, body) = request.into_parts();
    let bytes = to_bytes(body, max_bytes)
        .await
        .map_err(|_| ApiError::new(413, "Request body too large").into_response())?;
    Ok(Request::from_parts(parts, Body::from(bytes)))
}

#[cfg(test)]
async fn enforce_lan_pair_body_limit(request: Request<Body>) -> Result<Request<Body>, Response> {
    enforce_lan_body_limit(request, MAX_LAN_PAIR_BODY_BYTES).await
}

async fn lan_http(
    backend: Arc<dyn Backend>,
    companion: Arc<CompanionService>,
    request: Request<Body>,
) -> Response {
    if !backend.companion_enabled() || !lan_host_and_origin_allowed(request.headers(), &companion) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let path = request.uri().path();
    if !lan_allowed_http(request.method(), path) {
        return StatusCode::NOT_FOUND.into_response();
    }
    if path != "/api/companion/pair" && lan_session(request.headers(), &companion).is_none() {
        return StatusCode::UNAUTHORIZED.into_response();
    }
    let max_body_bytes = match (request.method(), path) {
        (&Method::POST, "/api/companion/commands") => MAX_LAN_COMMAND_BODY_BYTES,
        (&Method::POST, "/api/companion/pair") => MAX_LAN_PAIR_BODY_BYTES,
        _ => 0,
    };
    let request = match enforce_lan_body_limit(request, max_body_bytes).await {
        Ok(bounded) => bounded,
        Err(response) => return response,
    };
    http_request(backend, request).await
}

async fn lan_ws(
    backend: Arc<dyn Backend>,
    companion: Arc<CompanionService>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
    permits: Arc<Semaphore>,
) -> Response {
    if !backend.companion_enabled() || !lan_host_and_origin_allowed(&headers, &companion) {
        return StatusCode::FORBIDDEN.into_response();
    }
    // Subscribe before authenticating so revocations during the upgrade handshake cannot be missed.
    let mut session_changes = companion.subscribe_session_changes();
    let mut shutdown = companion.subscribe_transport(false);
    let Some(session_hash) = lan_session(&headers, &companion) else {
        return StatusCode::UNAUTHORIZED.into_response();
    };
    upgrade_ws(upgrade, &permits, move |socket| async move {
        if !backend.companion_enabled() || !companion.is_session_hash_active(&session_hash) {
            return;
        }
        let stream = socket_loop(socket, backend.clone(), "json");
        tokio::pin!(stream);
        loop {
            tokio::select! {
                biased;
                _ = shutdown.changed() => break,
                _ = &mut stream => break,
                // Immediately terminate active streams when a device is unpaired or its token rotates.
                changed = session_changes.changed() => {
                    if changed.is_err() || !companion.is_session_hash_active(&session_hash) { break; }
                }
                _ = tokio::time::sleep(Duration::from_millis(100)) => {
                    if !backend.companion_enabled() || !companion.is_session_hash_active(&session_hash) { break; }
                }
            }
        }
    })
}
/// Validate the incoming HTTP Host header to defend against DNS rebinding attacks.
/// Requests targeting the loopback router must originate from trusted local hosts.
pub fn allowed_host(host: Option<&str>) -> bool {
    let Some(host) = host.filter(|s| !s.is_empty() && !s.contains(['/', '\\', '?', '#', '@']))
    else {
        return false;
    };
    let Ok(url) = url::Url::parse(&format!("http://{host}")) else {
        return false;
    };
    url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none()
        && matches!(
            url.host_str(),
            Some("localhost" | "127.0.0.1" | "[::1]" | "tauri.localhost" | "testserver")
        )
}

pub fn allowed_origin(origin: Option<&str>) -> bool {
    let Some(origin) = origin.filter(|s| !s.is_empty()) else {
        return true;
    };
    let Ok(url) = url::Url::parse(origin) else {
        return false;
    };
    if !url.username().is_empty()
        || url.password().is_some()
        || !matches!(url.path(), "" | "/")
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return false;
    }
    match url.scheme() {
        "tauri" | "app" => url.host_str() == Some("localhost"),
        "http" | "https" => matches!(
            url.host_str(),
            Some("localhost" | "127.0.0.1" | "tauri.localhost" | "testserver")
        ),
        _ => false,
    }
}

// Fail closed on duplicate, empty, or non-UTF-8 Origin headers; allow absent Origin for native clients.
fn request_origin_allowed(headers: &HeaderMap) -> bool {
    single_header(headers, "origin")
        .is_ok_and(|origin| origin.is_none_or(|o| !o.is_empty() && allowed_origin(Some(o))))
}
fn cors_origin(origin: &str) -> bool {
    let Ok(url) = url::Url::parse(origin) else {
        return false;
    };
    (url.scheme() == "tauri"
        && url.host_str() == Some("localhost")
        && origin == "tauri://localhost")
        || (matches!(url.scheme(), "http" | "https")
            && matches!(
                url.host_str(),
                Some("localhost" | "127.0.0.1" | "tauri.localhost")
            )
            && url.username().is_empty()
            && url.password().is_none()
            && url.path() == "/"
            && url.query().is_none()
            && url.fragment().is_none())
}
async fn origin_security(request: Request<Body>, next: Next) -> Response {
    if !single_header(request.headers(), "host").is_ok_and(allowed_host) {
        return ApiError::new(403, "Access denied: Invalid or untrusted Host header.")
            .into_response();
    }
    let mut origins = request.headers().get_all("origin").iter();
    let origin = match (origins.next(), origins.next()) {
        (Some(first), None) => first.to_str().ok().map(str::to_string),
        _ => None,
    };
    if !matches!(
        *request.method(),
        Method::GET | Method::HEAD | Method::OPTIONS
    ) && !request_origin_allowed(request.headers())
    {
        return ApiError::new(403, "CSRF protection blocked request: Invalid Origin.")
            .into_response();
    }
    let preflight = request.method() == Method::OPTIONS
        && request
            .headers()
            .contains_key("access-control-request-method");
    let requested_headers = request
        .headers()
        .get("access-control-request-headers")
        .cloned();
    let mut response = if preflight {
        if origin.as_deref().is_some_and(cors_origin) {
            (StatusCode::OK, "OK").into_response()
        } else {
            (StatusCode::BAD_REQUEST, "Disallowed CORS origin").into_response()
        }
    } else {
        next.run(request).await
    };
    if let Some(origin) = origin.filter(|o| cors_origin(o)) {
        if let Ok(value) = HeaderValue::from_str(&origin) {
            response
                .headers_mut()
                .insert("access-control-allow-origin", value);
        }
        response.headers_mut().insert(
            "access-control-allow-credentials",
            HeaderValue::from_static("true"),
        );
        response
            .headers_mut()
            .insert("vary", HeaderValue::from_static("Origin"));
        if preflight {
            response.headers_mut().insert(
                "access-control-allow-methods",
                HeaderValue::from_static("DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT"),
            );
            response
                .headers_mut()
                .insert("access-control-max-age", HeaderValue::from_static("600"));
            if let Some(value) = requested_headers {
                response
                    .headers_mut()
                    .insert("access-control-allow-headers", value);
            }
        }
    }
    response
}
async fn http_request(backend: Arc<dyn Backend>, request: Request<Body>) -> Response {
    let (parts, body) = request.into_parts();
    let body = match to_bytes(body, 64 * 1024 * 1024).await {
        Ok(body) => body,
        Err(_) => return ApiError::new(413, "Request body too large").into_response(),
    };
    let mut upload_filename = None;
    let body = if parts.method == Method::POST && parts.uri.path() == "/api/analysis/import/motec" {
        use axum::extract::FromRequest;
        let upload = Request::from_parts(parts.clone(), Body::from(body));
        let mut multipart = match axum::extract::Multipart::from_request(upload, &()).await {
            Ok(value) => value,
            Err(_) => return ApiError::new(422, "Missing multipart file").into_response(),
        };
        let mut file = None;
        loop {
            match multipart.next_field().await {
                Ok(Some(field)) => {
                    if field.name() == Some("file") {
                        upload_filename = field.file_name().map(str::to_owned);
                        file = match field.bytes().await {
                            Ok(bytes) => Some(bytes.to_vec()),
                            Err(_) => {
                                return ApiError::new(400, "Invalid multipart file").into_response()
                            }
                        };
                        break;
                    }
                }
                Ok(None) => break,
                Err(_) => return ApiError::new(400, "Invalid multipart request").into_response(),
            }
        }
        match file {
            Some(file) => file,
            None => return ApiError::new(422, "Missing multipart file").into_response(),
        }
    } else {
        body.to_vec()
    };
    let path = match percent_encoding::percent_decode_str(parts.uri.path()).decode_utf8() {
        Ok(path) => path.into_owned(),
        Err(_) => return ApiError::new(400, "Invalid request path").into_response(),
    };
    let query = url::form_urlencoded::parse(parts.uri.query().unwrap_or("").as_bytes())
        .into_owned()
        .collect();
    let request = ApiRequest {
        method: parts.method.to_string(),
        path,
        query,
        headers: parts.headers,
        body,
        upload_filename,
    };
    match tokio::task::spawn_blocking(move || backend.request(request)).await {
        Ok(Ok(response)) => response.into_response(),
        Ok(Err(error)) => error.into_response(),
        Err(error) => {
            eprintln!("request worker failed: {error}");
            ApiError::internal("Operation failed", "Internal Server Error").into_response()
        }
    }
}
async fn ws_overlay(
    backend: Arc<dyn Backend>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
    permits: Arc<Semaphore>,
) -> Response {
    if !crate::platform::HUD_ENABLED {
        if !request_origin_allowed(&headers) {
            return StatusCode::FORBIDDEN.into_response();
        }
        return ApiError::new(501, "unsupported: HUD is not included in this build")
            .into_response();
    }
    ws_start(backend, headers, upgrade, "overlay", permits).await
}
async fn ws_start(
    backend: Arc<dyn Backend>,
    headers: HeaderMap,
    upgrade: WebSocketUpgrade,
    channel: &'static str,
    permits: Arc<Semaphore>,
) -> Response {
    if !request_origin_allowed(&headers) {
        return StatusCode::FORBIDDEN.into_response();
    }
    upgrade_ws(upgrade, &permits, move |s| socket_loop(s, backend, channel))
}
struct ClientGuard {
    backend: Arc<dyn Backend>,
    channel: &'static str,
}
impl Drop for ClientGuard {
    fn drop(&mut self) {
        self.backend.client_delta(self.channel, -1);
    }
}
async fn send(socket: &mut WebSocket, message: Message) -> bool {
    matches!(
        tokio::time::timeout(Duration::from_millis(750), socket.send(message)).await,
        Ok(Ok(()))
    )
}
async fn socket_loop(mut socket: WebSocket, backend: Arc<dyn Backend>, channel: &'static str) {
    backend.client_delta(channel, 1);
    let _guard = ClientGuard {
        backend: backend.clone(),
        channel,
    };
    if channel == "overlay" {
        let mut receiver = backend.overlay();
        for value in backend.initial_overlay_events() {
            if !send(&mut socket, Message::Text(value.to_string().into())).await {
                return;
            }
        }
        loop {
            tokio::select! {
                incoming=socket.recv()=>{if matches!(incoming,None|Some(Err(_))|Some(Ok(Message::Close(_)))){break;}}
                outgoing=receiver.recv()=>{match outgoing{Ok(value)=>if !send(&mut socket,Message::Text(value.to_string().into())).await{break;},Err(broadcast::error::RecvError::Lagged(_))=>{let _=send(&mut socket,Message::Close(Some(CloseFrame{code:1013,reason:"Slow consumer".into()}))).await;break;},Err(_)=>break}}
            }
        }
    } else {
        let mut receiver = backend.telemetry();
        loop {
            tokio::select! {
                incoming=socket.recv()=>{if matches!(incoming,None|Some(Err(_))|Some(Ok(Message::Close(_)))){break;}}
                changed=receiver.changed()=>{if changed.is_err(){break;}let value=receiver.borrow_and_update().clone();if let Some(value)=value {let message=if channel=="binary"{Message::Binary(crate::telemetry::pack_binary(&value).into())}else{Message::Text(value.to_string().into())};if !send(&mut socket,message).await{break;}}}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn lan_pair_body_limit_rejects_oversized_and_allows_small_payloads() {
        let small = Request::builder()
            .method("POST")
            .uri("/api/companion/pair")
            .body(Body::from(vec![b'a'; 128]))
            .unwrap();
        assert!(enforce_lan_pair_body_limit(small).await.is_ok());

        let header_oversized = Request::builder()
            .method("POST")
            .uri("/api/companion/pair")
            .header(
                axum::http::header::CONTENT_LENGTH,
                (MAX_LAN_PAIR_BODY_BYTES + 1).to_string(),
            )
            .body(Body::empty())
            .unwrap();
        assert_eq!(
            enforce_lan_pair_body_limit(header_oversized)
                .await
                .unwrap_err()
                .status(),
            StatusCode::PAYLOAD_TOO_LARGE
        );

        let stream_oversized = Request::builder()
            .method("POST")
            .uri("/api/companion/pair")
            .body(Body::from(vec![b'a'; MAX_LAN_PAIR_BODY_BYTES + 1]))
            .unwrap();
        assert_eq!(
            enforce_lan_pair_body_limit(stream_oversized)
                .await
                .unwrap_err()
                .status(),
            StatusCode::PAYLOAD_TOO_LARGE
        );
    }
}
