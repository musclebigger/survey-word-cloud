mod auth;
mod db;
mod error;
mod survey;

use axum::{Router, extract::DefaultBodyLimit, routing::get};
use sqlx::SqlitePool;
use std::{path::Path, sync::Arc};
use tower_http::trace::TraceLayer;

#[derive(Clone)]
struct State {
    pool: SqlitePool,
    public_url: Arc<str>,
    password_hash: Arc<str>,
    secure_cookies: bool,
    updates: survey::Updates,
}

pub async fn app(
    database: &Path,
    public_url: String,
    password: &str,
    secure_cookies: bool,
) -> Result<Router, Box<dyn std::error::Error + Send + Sync>> {
    let state = State {
        pool: db::connect(database).await?,
        public_url: public_url.trim_end_matches('/').into(),
        password_hash: auth::hash(password)?.into(),
        secure_cookies,
        updates: Default::default(),
    };
    Ok(Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(survey::routes())
        .route("/api/host/login", axum::routing::post(auth::login))
        .layer(DefaultBodyLimit::max(8 * 1024))
        .layer(TraceLayer::new_for_http())
        .with_state(state))
}
