CREATE TABLE store_settings (
    id INT PRIMARY KEY,
    store_name VARCHAR(100) NOT NULL,
    announcement VARCHAR(255) NOT NULL
);
INSERT INTO store_settings VALUES (1, 'MakerShop', '첫 컬렉션을 준비하고 있어요.');
