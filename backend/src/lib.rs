//! Word Rise backend.
//!
//! Layers (each depends only on the ones below it):
//! - `http`    — axum transport: routes, extractors, status codes, cookies, SSE
//! - `service` — use cases: validation, transactions, change notifications
//! - `store`   — SQL persistence, row ↔ domain mapping
//! - `domain`  — entities and business rules, no IO

mod db;
mod domain;
mod error;
mod http;
mod service;
mod store;

use axum::Router;
use std::path::Path;

pub async fn app(
    database: &Path,
    host_password: &str,
    secure_cookies: bool,
) -> Result<Router, Box<dyn std::error::Error + Send + Sync>> {
    let pool = db::connect(database).await?;
    let app = service::App::new(pool, service::auth::hash_password(host_password)?);
    Ok(http::router(http::State {
        app,
        secure_cookies,
    }))
}
