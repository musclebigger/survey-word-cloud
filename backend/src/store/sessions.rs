use super::{Conn, new_id};
use crate::error::Result;

/// Creates a host session valid for `seconds` and returns its token.
pub async fn insert(conn: &mut Conn, seconds: i64) -> Result<String> {
    let token = new_id();
    sqlx::query("INSERT INTO host_sessions (token, expires_at) VALUES (?, unixepoch() + ?)")
        .bind(&token)
        .bind(seconds)
        .execute(conn)
        .await?;
    Ok(token)
}

pub async fn is_valid(conn: &mut Conn, token: &str) -> Result<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM host_sessions WHERE token = ? AND expires_at > unixepoch())",
    )
    .bind(token)
    .fetch_one(conn)
    .await?)
}
