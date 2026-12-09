//! Application errors. Transport-agnostic: the HTTP layer maps kinds to status codes
//! (`http::error`), the store layer maps database failures (`store`).

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    /// The request is well-formed but breaks a validation rule.
    Invalid(&'static str),
    NotFound(&'static str),
    /// The request conflicts with the current state (e.g. answering a closed board).
    Conflict(&'static str),
    Unauthorized(&'static str),
    /// The database is temporarily locked; the client may retry.
    Busy,
    Internal(&'static str),
}

impl Error {
    /// Stable machine-readable code returned to clients.
    pub fn code(self) -> &'static str {
        match self {
            Self::Invalid(code)
            | Self::NotFound(code)
            | Self::Conflict(code)
            | Self::Unauthorized(code)
            | Self::Internal(code) => code,
            Self::Busy => "database_busy",
        }
    }
}

pub type Result<T> = std::result::Result<T, Error>;
