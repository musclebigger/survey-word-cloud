mod config;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error + Send + Sync>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let config = config::Config::load()?;
    let listener = tokio::net::TcpListener::bind(&config.bind).await?;
    let app = survey_word_cloud::app(
        &config.database,
        config.public_url.clone(),
        &config.password,
        config.public_url.starts_with("https://"),
    )
    .await?;
    tracing::info!(address = %listener.local_addr()?, "server listening");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
