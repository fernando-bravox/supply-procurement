# Supply · Purchase requests

**PHP · JavaScript · HTML · CSS · MySQL**

Create, edit and remove pending requisitions. Review quantities and costs, then approve or decline. Approval records a purchase order and locks the request.

[Open application ↗](https://fernando-bravox.github.io/fernando-bravox/supply.html) · [Portfolio](https://fernando-bravox.github.io/fernando-bravox/)

![Supply application](preview.jpg)

## Workflow

Filter purchase requests, review approvals, print the list or export the matching records. The interface starts in English. Choose ES for Spanish or EN to switch back. The browser remembers your selection.

Download [index.html](https://github.com/fernando-bravox/supply-procurement/raw/refs/heads/main/index.html) and open it locally in a desktop browser. The standalone application saves changes in browser storage and uses fictional data. The API edition runs separately.

## Server edition

Use PHP 8.2+ and PDO MySQL. Create a dedicated operations database and load [schema.sql](schema.sql). Set MYSQL_DSN, MYSQL_USER and MYSQL_PASSWORD in your local environment. The default DSN uses 127.0.0.1 and the operations database. Tested with MariaDB 11.8. Each approval and purchase insert share an InnoDB transaction. A unique foreign key prevents double issuance.

Run `php -S 127.0.0.1:8181 -t public` and open http://127.0.0.1:8181. In another terminal run `python3 test.py` to seed fictional data and test the API against a disposable database. Refresh the page to load the records.

GET /api.php lists records. POST /api.php accepts application/json. See [test requests](test.py). Use `python3 build.py` to regenerate the offline application. Keep the service local until HTTPS and a reverse proxy are configured.

## Accounts and local data

Install PHP 8.2+ with PDO SQLite and PDO MySQL. Run the server with `-t public` and open `account.php` to register. Sessions and password hashes persist locally; each account has isolated operational records. Account profiles, recent activity and logout are available from the workspace. No cloud database subscription is required. `data/` contains runtime SQLite data and PHP sessions and is excluded from Git; the schema is in `database/accounts.sql`. Set `APP_DATA_DIR` to your private persistent directory. Configure HTTPS, `COOKIE_SECURE=true` and `APP_ORIGIN` before public deployment. For an existing installation, apply `database/migrate-existing.sql` once before updating; old rows have no owner and remain hidden until migrated by an administrator.
No password reset/email delivery is configured. Use `python3 test.py` on a disposable instance to test registration and the workflow.
