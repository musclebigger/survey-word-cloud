#![allow(dead_code)]

use reqwest::{Client, StatusCode};
use serde_json::{Value, json};
use std::time::Duration;

pub const PASSWORD: &str = "integration-password";

pub struct TestServer {
    _directory: tempfile::TempDir,
    pub base: String,
    pub host: Client,
}

pub fn client() -> Client {
    Client::builder()
        .no_proxy()
        .cookie_store(true)
        .timeout(Duration::from_secs(15))
        .build()
        .unwrap()
}

impl TestServer {
    pub async fn start() -> Self {
        let directory = tempfile::tempdir().unwrap();
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let app = survey_word_cloud::app(&directory.path().join("test.db"), PASSWORD, false)
            .await
            .unwrap();
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let host = client();
        let (status, _) = send(
            host.post(format!("{base}/api/host/login"))
                .json(&json!({ "password": PASSWORD })),
        )
        .await;
        assert_eq!(status, StatusCode::NO_CONTENT);
        Self {
            _directory: directory,
            base,
            host,
        }
    }

    pub fn url(&self, path: &str) -> String {
        format!("{}{path}", self.base)
    }

    pub async fn get(&self, path: &str) -> (StatusCode, Value) {
        send(self.host.get(self.url(path))).await
    }

    pub async fn post(&self, path: &str, body: Value) -> (StatusCode, Value) {
        send(self.host.post(self.url(path)).json(&body)).await
    }

    pub async fn put(&self, path: &str, body: Value) -> (StatusCode, Value) {
        send(self.host.put(self.url(path)).json(&body)).await
    }

    pub async fn patch(&self, path: &str, body: Value) -> (StatusCode, Value) {
        send(self.host.patch(self.url(path)).json(&body)).await
    }

    pub async fn delete(&self, path: &str) -> (StatusCode, Value) {
        send(self.host.delete(self.url(path))).await
    }

    pub async fn event(&self) -> String {
        let (status, event) = self
            .post("/api/host/events", json!({ "name": "Workshop" }))
            .await;
        assert_eq!(status, StatusCode::CREATED);
        event["id"].as_str().unwrap().to_owned()
    }

    /// Creates a board and returns its detail.
    pub async fn board(&self, event: &str, effect: &str, questions: Value) -> Value {
        let (status, board) = self
            .post(
                &format!("/api/host/events/{event}/boards"),
                json!({ "title": "Board", "effect_id": effect, "questions": questions }),
            )
            .await;
        assert_eq!(status, StatusCode::CREATED, "{board}");
        board
    }

    pub async fn open(&self, board: &str) {
        let (status, _) = self
            .post(&format!("/api/host/boards/{board}/open"), json!({}))
            .await;
        assert_eq!(status, StatusCode::OK);
    }

    pub async fn results(&self, board: &str) -> Value {
        let (status, results) = self.get(&format!("/api/host/boards/{board}/results")).await;
        assert_eq!(status, StatusCode::OK);
        results
    }
}

pub async fn send(request: reqwest::RequestBuilder) -> (StatusCode, Value) {
    let response = request.send().await.unwrap();
    let status = response.status();
    let body = response.json().await.unwrap_or(Value::Null);
    (status, body)
}

/// A participant who has joined `board`.
pub async fn guest(base: &str, board: &str) -> Client {
    let guest = client();
    let (status, _) = send(guest.post(format!("{base}/api/boards/{board}/join"))).await;
    assert_eq!(status, StatusCode::OK);
    guest
}

pub async fn answer(guest: &Client, base: &str, board: &str, body: Value) -> (StatusCode, Value) {
    send(
        guest
            .post(format!("{base}/api/boards/{board}/submissions"))
            .json(&body),
    )
    .await
}

pub fn id(value: &Value) -> String {
    value["id"].as_str().unwrap().to_owned()
}
