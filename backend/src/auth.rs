use crate::{
    State,
    error::{Error, Result},
};
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};
use axum::{Json, extract::State as AxumState, http::StatusCode};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use serde::Deserialize;
use uuid::Uuid;

pub fn hash(password: &str) -> std::result::Result<String, std::io::Error> {
    let salt = SaltString::encode_b64(Uuid::new_v4().as_bytes())
        .map_err(|error| std::io::Error::other(error.to_string()))?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| std::io::Error::other(error.to_string()))
}

pub fn cookie(
    name: String,
    value: String,
    path: String,
    secure: bool,
    seconds: i64,
) -> Cookie<'static> {
    Cookie::build((name, value))
        .path(path)
        .secure(secure)
        .http_only(true)
        .same_site(SameSite::Strict)
        .max_age(time::Duration::seconds(seconds))
        .build()
}

#[derive(Deserialize)]
pub struct Login {
    password: String,
}

pub async fn login(
    AxumState(state): AxumState<State>,
    jar: CookieJar,
    Json(input): Json<Login>,
) -> Result<(CookieJar, StatusCode)> {
    let hash = state.password_hash.clone();
    let valid = tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash).is_ok_and(|hash| {
            Argon2::default()
                .verify_password(input.password.as_bytes(), &hash)
                .is_ok()
        })
    })
    .await
    .map_err(|_| Error(StatusCode::INTERNAL_SERVER_ERROR, "login_failed"))?;
    if !valid {
        return Err(Error(StatusCode::UNAUTHORIZED, "invalid_credentials"));
    }
    let token = Uuid::new_v4().to_string();
    sqlx::query("INSERT INTO host_sessions VALUES (?, unixepoch() + 43200)")
        .bind(&token)
        .execute(&state.pool)
        .await?;
    Ok((
        jar.add(cookie(
            "host".into(),
            token,
            "/api/host".into(),
            state.secure_cookies,
            43200,
        )),
        StatusCode::NO_CONTENT,
    ))
}

pub async fn require(state: &State, jar: &CookieJar) -> Result<()> {
    let unauthorized = || Error(StatusCode::UNAUTHORIZED, "host_login_required");
    let token = jar.get("host").ok_or_else(unauthorized)?.value();
    let valid: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM host_sessions WHERE token = ? AND expires_at > unixepoch())",
    )
    .bind(token)
    .fetch_one(&state.pool)
    .await?;
    if !valid {
        return Err(unauthorized());
    }
    Ok(())
}
