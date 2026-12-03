"""Read-only database and public Storage checks. Never print credentials or rows."""
import os
import sys
import time
import urllib.request
from urllib.parse import urlsplit


def check_database():
    import psycopg

    # A separate monitoring role with SELECT on company_info is recommended.
    with psycopg.connect(
        host=os.environ["MONITOR_DB_HOST"],
        port=int(os.environ.get("MONITOR_DB_PORT", "5432")),
        dbname=os.environ.get("MONITOR_DB_NAME", "postgres"),
        user=os.environ["MONITOR_DB_USER"],
        password=os.environ["MONITOR_DB_PASSWORD"],
        sslmode="require",
        connect_timeout=15,
        options="-c default_transaction_read_only=on -c statement_timeout=10000",
        application_name="grupo-aaa-availability-monitor",
    ) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SHOW transaction_read_only")
            if cursor.fetchone()[0] != "on":
                raise RuntimeError("Read-only mode required")
            cursor.execute("SELECT EXISTS (SELECT 1 FROM public.company_info)")
            if cursor.fetchone()[0] is not True:
                raise RuntimeError("Company data missing")
        connection.rollback()


def check_storage():
    url = os.environ["MONITOR_IMAGE_URL"]
    parsed = urlsplit(url)
    if (parsed.scheme != "https" or not parsed.hostname
            or not parsed.hostname.endswith(".supabase.co")
            or parsed.username or parsed.password or parsed.query
            or not parsed.path.startswith("/storage/v1/object/public/")):
        raise ValueError("Expected a public Supabase image URL")
    # No redirects: never follow an unexpected destination.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    request = urllib.request.Request(url, headers={"Range": "bytes=0-1023"})
    with urllib.request.build_opener(NoRedirect).open(request, timeout=20) as response:
        if response.status not in (200, 206):
            raise RuntimeError("Unexpected HTTP status")
        if not response.headers.get("Content-Type", "").lower().startswith("image/"):
            raise RuntimeError("Expected image content")
        if not response.read(1024):
            raise RuntimeError("Empty image response")


def run_check(label, check, sleep=time.sleep):
    for attempt in range(3):
        try:
            check()
            print(f"{label}: OK", flush=True)
            return True
        except Exception:
            # Exception strings can contain passwords, URLs or database details.
            print(f"{label}: intento {attempt + 1}/3 fallido", flush=True)
            if attempt < 2:
                sleep(10)
    print(f"::error::{label}: no disponible o configuración incorrecta")
    return False


def main():
    results = [run_check("Base de datos", check_database),
               run_check("Imagen pública", check_storage)]
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
