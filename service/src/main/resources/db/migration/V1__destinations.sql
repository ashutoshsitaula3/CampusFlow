CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE destination (
    id text PRIMARY KEY,
    name text NOT NULL,
    position geography(Point, 4326) NOT NULL
);
CREATE INDEX destination_position_idx ON destination USING gist(position);
