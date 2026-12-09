//! Cookies and the extractors that read them: `HostSession` (signed-in host) and `Guest`
//! (participant identity, scoped to the participant API).

use super::State;
use crate::{
    error::{Error, Result},
    service::auth::SESSION_SECONDS,
};
use axum::{
    Json,
    extract::{FromRequestParts, State as AxumState},
    http::{StatusCode, request::Parts},
};
use axum_extra::extract::cookie::{Cookie, CookieJar, SameSite};
use serde::Deserialize;
use std::convert::Infallible;

const HOST_COOKIE: &str = "host";
const HOST_COOKIE_PATH: &str = "/api/host";
const GUEST_COOKIE: &str = "guest";
const GUEST_COOKIE_PATH: &str = "/api/boards";
const GUEST_SECONDS: i64 = 7 * 24 * 60 * 60;

fn cookie(
    name: &'static str,
    value: String,
    path: &'static str,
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
    let token = state.app.login(input.password).await?;
    let jar = jar.add(cookie(
        HOST_COOKIE,
        token,
        HOST_COOKIE_PATH,
        state.secure_cookies,
        SESSION_SECONDS,
    ));
    Ok((jar, StatusCode::NO_CONTENT))
}

/// Proof that the request comes from a signed-in host. Add it as a handler argument.
pub struct HostSession;

impl FromRequestParts<State> for HostSession {
    type Rejection = Error;

    async fn from_request_parts(parts: &mut Parts, state: &State) -> Result<Self> {
        let jar = CookieJar::from_headers(&parts.headers);
        let token = jar
            .get(HOST_COOKIE)
            .ok_or(Error::Unauthorized("host_login_required"))?;
        if state.app.host_session_is_valid(token.value()).await? {
            Ok(Self)
        } else {
            Err(Error::Unauthorized("host_login_required"))
        }
    }
}

/// The participant's anonymous id, if they joined. Never rejects.
pub struct Guest(pub Option<String>);

impl Guest {
    pub fn required(self) -> Result<String> {
        self.0.ok_or(Error::Unauthorized("join_required"))
    }

    /// Returns the existing id, or a new one plus the cookie that stores it.
    pub fn ensure(self, secure: bool, jar: CookieJar) -> (String, CookieJar) {
        match self.0 {
            Some(id) => (id, jar),
            None => {
                let id = uuid::Uuid::new_v4().to_string();
                let jar = jar.add(cookie(
                    GUEST_COOKIE,
                    id.clone(),
                    GUEST_COOKIE_PATH,
                    secure,
                    GUEST_SECONDS,
                ));
                (id, jar)
            }
        }
    }
}

impl FromRequestParts<State> for Guest {
    type Rejection = Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        _: &State,
    ) -> std::result::Result<Self, Infallible> {
        let jar = CookieJar::from_headers(&parts.headers);
        let id = jar
            .get(GUEST_COOKIE)
            .map(|cookie| cookie.value())
            .filter(|value| uuid::Uuid::parse_str(value).is_ok())
            .map(str::to_owned);
        Ok(Self(id))
    }
}
