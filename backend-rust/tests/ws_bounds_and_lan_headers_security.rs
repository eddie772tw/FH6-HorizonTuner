use axum::{body::Body, http::HeaderValue as Hv};
use fh6_backend::{app::App, network::*, storage};
use std::{thread::sleep, time::Duration};
use tower::ServiceExt;
use tungstenite::{client::IntoClientRequest as Req, Error as E, Message as Msg};

async fn deny(r: &axum::Router, u: &str, h: &str, ex: &[(&str, &[u8])]) {
    let b = axum::http::Request::builder().uri(u).header("host", h);
    let b = ex
        .iter()
        .fold(b, |b, (k, v)| b.header(*k, Hv::from_bytes(v).unwrap()));
    let req = b.body(Body::empty()).unwrap();
    assert_eq!(r.clone().oneshot(req).await.unwrap().status(), 403);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn ws_bounds_and_lan_or_desktop_duplicate_headers_are_enforced() {
    let root = tempfile::tempdir().unwrap();
    storage::save_settings(root.path(), &serde_json::json!({"companion_enabled": true})).unwrap();
    let app = App::new(root.path()).unwrap();
    let ln = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = ln.local_addr().unwrap().port();
    app.companion.set_lan_port(Some(port));
    let tok = app.companion.generate_qr_payload(Some(port)).token;
    let (_, sid) = app.companion.pair(&tok, "t", "ws-bounds").unwrap();
    let lan = lan_router(app.clone(), app.companion.clone());
    let (wf, h) = ("/api/companion/workflow", format!("127.0.0.1:{port}"));
    let o = format!("http://{h}");
    let dup = [("origin", o.as_bytes()), ("origin", b"http://e.test")];
    deny(&lan, wf, &h, &dup).await;
    deny(&lan, wf, &h, &[("host", b"e.test:8002")]).await;
    deny(&lan, wf, &h, &[("origin", b"\xff")]).await;
    let (desk, u) = (desktop_router(app), "/api/settings");
    deny(&desk, u, "127.0.0.1:8001", &[("host", b"x")]).await;
    let srv = tokio::spawn(async move { axum::serve(ln, lan).await.unwrap() });
    let job = tokio::task::spawn_blocking(move || {
        let url = format!("ws://127.0.0.1:{port}/ws/telemetry");
        let ck: Hv = format!("companion_session={sid}").parse().unwrap();
        let dial = || {
            let mut r = Req::into_client_request(url.as_str()).unwrap();
            r.headers_mut().insert("cookie", ck.clone());
            tungstenite::connect(r)
        };
        let (mut ws, _) = dial().unwrap();
        ws.send(Msg::Ping(vec![1].into())).unwrap();
        assert!(matches!(ws.read(), Ok(Msg::Pong(_))));
        let over = MAX_WS_INCOMING_BYTES + 1;
        ws.send(Msg::from("x".repeat(over))).unwrap();
        assert!(matches!(ws.read(), Ok(Msg::Close(_)) | Err(_)));
        let cap = MAX_LAN_WS_CONNECTIONS;
        let mut conns: Vec<_> = (0..cap).map(|_| dial().unwrap().0).collect();
        assert!(matches!(dial(), Err(E::Http(r)) if r.status().as_u16() == 429));
        let _ = conns.pop().unwrap().close(None);
        assert!((0..80).any(|_| (sleep(Duration::from_millis(25)), dial().is_ok()).1));
    });
    job.await.unwrap();
    srv.abort();
}
