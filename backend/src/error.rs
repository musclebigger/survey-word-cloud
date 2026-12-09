use axum::{
    Json,
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;

pub struct Error(pub StatusCode, pub &'static str);
pub type Result<T> = std::result::Result<T, Error>;

#[derive(Serialize)]
struct ErrorBody {
    error: &'static str,
}

impl IntoResponse for Error {
    fn into_response(self) -> Response {
        (self.0, Json(ErrorBody { error: self.1 })).into_response()
    }
}

impl From<sqlx::Error> for Error {
    fn from(error: sqlx::Error) -> Self {
        tracing::error!(%error, "database request failed");
        if error
            .as_database_error()
            .and_then(|error| error.code())
            .is_some_and(|code| matches!(code.as_ref(), "5" | "6" | "261" | "262" | "517" | "773"))
        {
            return Self(StatusCode::SERVICE_UNAVAILABLE, "database_busy");
        }
        Self(StatusCode::INTERNAL_SERVER_ERROR, "database_error")
    }
}

pub fn required(value: &str, max: usize) -> Result<&str> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max {
        return Err(Error(StatusCode::UNPROCESSABLE_ENTITY, "invalid_text"));
    }
    Ok(value)
}
