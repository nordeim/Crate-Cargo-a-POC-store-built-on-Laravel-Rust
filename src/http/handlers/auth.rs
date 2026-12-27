use laravel::auth::Auth;
use laravel::hash::Password;
use laravel::inertia::{self, Inertia, Page, props};
use laravel::model::create;
use laravel::prelude::*;
use laravel::rate_limit::Limit;

use crate::http::handlers::store::cart;
use crate::models::User;

/// Guests sign in with email and password. The password is `Password`, not
/// `String`, so the plain text never reaches logs and over-long values fail
/// validation on the field.
#[laravel::input]
#[validate(anyone)]
pub struct Login {
    #[transform(lowercase)]
    #[validate(required, email)]
    email: String,
    #[validate(required)]
    password: Password,
    #[serde(default)]
    remember: bool,
}

/// Registration requires a confirmed password; `unique(User::email)` runs
/// after the `lowercase` transform, so case variants collide as intended.
#[laravel::input]
#[validate(anyone)]
pub struct SignUp {
    #[validate(required, max_length(255))]
    name: String,
    #[transform(lowercase)]
    #[validate(required, email, unique(User::email))]
    email: String,
    #[validate(required, password, confirmed)]
    password: Password,
}

/// The login page. `#[laravel::auth::page(login)]` is how `Authenticate`
/// knows where to send guests.
#[laravel::auth::page(login)]
pub async fn show_login() -> Page {
    inertia::render("auth/Login", props! {})
}

/// Email + password sign-in. `attempt` regenerates the session ID on success
/// (session-fixation defence), which would orphan the session-keyed database
/// cart — so the cart is re-keyed to the new session right after.
pub async fn login(session: Session, auth: Auth<User>, Valid(form): Valid<Login>) -> laravel::Result<Redirect> {
    let old_session = session.id();

    auth.attempt(&form.email, &form.password)
        .remember(form.remember)
        .throttle(Limit::per_minute(5))
        .await?;

    cart::rekey_cart(&session, &old_session).await?;

    Ok(Redirect::to("/"))
}

pub async fn show_register() -> Page {
    inertia::render("auth/Register", props! {})
}

/// Create the account and sign straight in. `create!` hashes the password,
/// so plain text never reaches the database.
pub async fn register(session: Session, auth: Auth<User>, Valid(form): Valid<SignUp>) -> laravel::Result<Redirect> {
    let old_session = session.id();

    let user = create!(User {
        name: &form.name,
        email: &form.email,
        password: &form.password,
    })
    .await?;

    auth.login(&user).await?;
    cart::rekey_cart(&session, &old_session).await?;

    Ok(Redirect::to("/"))
}

/// Sign out everywhere: clears the session, regenerates the CSRF token and
/// invalidates "remember me" cookies on all devices. History encryption (on
/// in the Inertia middleware) plus `clear_history` keeps the back button
/// from restoring signed-in pages.
pub async fn logout(auth: Auth<User>, inertia: Inertia) -> laravel::Result<Redirect> {
    auth.logout().await?;

    inertia.clear_history();

    Ok(Redirect::to("/"))
}
