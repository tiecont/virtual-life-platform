-- Only the private operator review library. Never joined by runtime catalog reads.
CREATE TABLE pet_review_images (
  sha256 text PRIMARY KEY CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  batch text NOT NULL CHECK (batch ~ '^[a-z0-9-]{1,40}$'),
  pet text NOT NULL CHECK (pet ~ '^[a-z0-9-]{1,48}$'),
  form smallint NOT NULL CHECK (form BETWEEN 1 AND 3),
  title text NOT NULL, rank text NOT NULL,
  width integer NOT NULL CHECK (width>0), height integer NOT NULL CHECK (height>0),
  source jsonb NOT NULL CHECK (jsonb_typeof(source)='object'),
  preview bytea NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','approved','revise')),
  note text NOT NULL DEFAULT '',
  r2_key text UNIQUE NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(batch,pet,form)
);
CREATE TABLE pet_review_history (
  sha256 text NOT NULL REFERENCES pet_review_images(sha256),
  revision integer NOT NULL,
  actor text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','approved','revise')),
  note text NOT NULL,
  r2_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sha256,revision)
);
CREATE INDEX pet_review_status_idx ON pet_review_images(status,batch,pet);
