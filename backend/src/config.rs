use std::{env, path::PathBuf};

pub struct Config {
    pub bind: String,
    pub database: PathBuf,
    /// Set when the public URL is HTTPS, so cookies are marked `Secure`.
    pub secure_cookies: bool,
    pub password: String,
}

impl Config {
    pub fn load() -> Result<Self, Box<dyn std::error::Error + Send + Sync>> {
        let password =
            env::var("SURVEY_HOST_PASSWORD").map_err(|_| "SURVEY_HOST_PASSWORD is required")?;
        if password.chars().count() < 12 {
            return Err("SURVEY_HOST_PASSWORD must have at least 12 characters".into());
        }
        Ok(Self {
            bind: env::var("SURVEY_BIND").unwrap_or_else(|_| "127.0.0.1:8080".into()),
            database: env::var_os("SURVEY_DATABASE")
                .map(PathBuf::from)
                .unwrap_or_else(|| "survey.db".into()),
            secure_cookies: env::var("SURVEY_PUBLIC_URL")
                .is_ok_and(|url| url.starts_with("https://")),
            password,
        })
    }
}
