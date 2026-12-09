//! Persistence: SQL only. Functions take a connection so the service layer owns transactions.
//! Rows are mapped to domain types here; the domain never sees sqlx.

pub mod answers;
pub mod boards;
pub mod events;
pub mod questions;
pub mod results;
pub mod sessions;

use crate::error::Error;

pub type Conn = sqlx::SqliteConnection;

impl From<sqlx::Error> for Error {
    fn from(error: sqlx::Error) -> Self {
        tracing::error!(%error, "database request failed");
        let busy = error
            .as_database_error()
            .and_then(|error| error.code())
            .is_some_and(|code| matches!(code.as_ref(), "5" | "6" | "261" | "262" | "517" | "773"));
        if busy {
            Self::Busy
        } else {
            Self::Internal("database_error")
        }
    }
}

fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}
