# PV System Designer seller dashboard

Sign in with an authorized PV Designer seller account to issue access codes and manage subscriptions. [Open the seller dashboard](https://pelailes-cmd.github.io/pvdesigner-access/)

## Managing access

- Choose **Issue access code**, enter the buyer and plan, and copy the message for the buyer. A 30-, 90- or 365-day term starts when the buyer first activates the Android app. Lifetime access is also available.
- Search by buyer, code or payment reference. Select **Expiring soon** to find plans ending within seven days.
- Open **Manage** to renew a plan, record a renewal reference, transfer access to a new phone, revoke or restore access, or review the subscription history. A transfer generates a replacement code and preserves the remaining term.

Subscriber records and seller permissions are held in the PV Designer Supabase project. The project owner grants a confirmed Supabase account seller access by adding its user ID to `pv_access.sellers`. The Android app checks buyer codes against the same project.

## Running the website

The website is served from `docs/`. To preview it locally, run the following command from this repository and open `http://127.0.0.1:8080/`.

```sh
python -m http.server 8080 --bind 127.0.0.1 --directory docs
```

GitHub Pages publishes the `/docs` folder from the `main` branch. Links, scripts and API configuration use relative paths so the site also works under its GitHub Pages project URL. `docs/config.json` contains the Supabase project URL and its public publishable key. Supabase authenticates each seller and authorizes each management request.
