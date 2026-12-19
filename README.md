# Supply · Purchase requests

**PHP · JavaScript · HTML · CSS · MySQL**

Approve the hydraulic seals request. A $212 purchase order is created. Repeat decisions are rejected.

[Open live demo ↗](https://fernando-bravox.github.io/fernando-bravox/supply.html) · [All seven projects](https://fernando-bravox.github.io/fernando-bravox/)

![Supply application](preview.jpg)

## Try it

Filter purchase requests, review approvals, print the list or export the matching records. The interface starts in English. Choose ES for Spanish or EN to switch back. The browser remembers your selection.

Download [index.html](https://github.com/fernando-bravox/supply-procurement/raw/refs/heads/main/index.html) and open it locally in a desktop browser. The standalone demo saves changes in browser storage and uses fictional data. The API edition runs separately.

## Server edition

Use PHP 8.2+ and PDO MySQL. Create a dedicated operations database and load [schema.sql](schema.sql). Set MYSQL_DSN, MYSQL_USER and MYSQL_PASSWORD in your local environment. The default DSN uses 127.0.0.1 and the operations database. Tested with MariaDB 11.8. Each approval and purchase insert share an InnoDB transaction. A unique foreign key prevents double issuance.

Run `php -S 127.0.0.1:8181 -t public` and open http://127.0.0.1:8181. In another terminal run `python3 test.py` to seed fictional data and test the API against a disposable database. Refresh the page to load the records.

GET /api.php lists records. POST /api.php accepts application/json. See [test requests](test.py). Use `python3 build.py` to regenerate the offline demo. Keep the unauthenticated service on localhost.
