-- Never discard a remaining image, including when the Java migration was not loaded.
ALTER TABLE product ADD CONSTRAINT images_moved CHECK (image IS NULL);
ALTER TABLE product DROP CONSTRAINT images_moved, DROP COLUMN image;
