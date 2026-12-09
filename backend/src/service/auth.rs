use super::App;
use crate::{
    error::{Error, Result},
    store::sessions,
};
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier, password_hash::SaltString};

pub const SESSION_SECONDS: i64 = 12 * 60 * 60;

pub fn hash_password(password: &str) -> std::result::Result<String, std::io::Error> {
    let salt = SaltString::encode_b64(uuid::Uuid::new_v4().as_bytes())
        .map_err(|error| std::io::Error::other(error.to_string()))?;
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|error| std::io::Error::other(error.to_string()))
}

impl App {
    /// Verifies the host password and returns a new session token.
    pub async fn login(&self, password: String) -> Result<String> {
        let hash = self.password_hash.clone();
        let valid = tokio::task::spawn_blocking(move || {
            PasswordHash::new(&hash).is_ok_and(|hash| {
                Argon2::default()
                    .verify_password(password.as_bytes(), &hash)
                    .is_ok()
            })
        })
        .await
        .map_err(|_| Error::Internal("login_failed"))?;
        if !valid {
            return Err(Error::Unauthorized("invalid_credentials"));
        }
        let mut conn = self.pool.acquire().await?;
        sessions::insert(&mut conn, SESSION_SECONDS).await
    }

    pub async fn host_session_is_valid(&self, token: &str) -> Result<bool> {
        let mut conn = self.pool.acquire().await?;
        sessions::is_valid(&mut conn, token).await
    }
}
