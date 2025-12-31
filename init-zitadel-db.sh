#!/bin/bash
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    CREATE DATABASE zitadel;
    CREATE USER zitadel WITH PASSWORD 'zitadel';
    GRANT ALL PRIVILEGES ON DATABASE zitadel TO zitadel;
    ALTER DATABASE zitadel OWNER TO zitadel;
    ALTER DATABASE zitadel OWNER TO zitadel;
EOSQL
