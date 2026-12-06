-- Additive, version-bound product media metadata; no binary payloads.
CREATE TABLE IF NOT EXISTS so_product_media(
 product TEXT NOT NULL, revision INTEGER NOT NULL, media_json TEXT NOT NULL CHECK(length(media_json)<=24000),
 PRIMARY KEY(product,revision), FOREIGN KEY(product,revision) REFERENCES so_editions(product,revision)
);
CREATE TRIGGER IF NOT EXISTS so_product_media_noedit BEFORE UPDATE ON so_product_media BEGIN SELECT RAISE(ABORT,'immutable_product_media'); END;
