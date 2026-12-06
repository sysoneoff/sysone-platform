-- Product-scoped cosmetic achievements; separate from legacy badges.
CREATE TABLE IF NOT EXISTS so_game_achievements(
 product TEXT NOT NULL REFERENCES products(id), achievement TEXT NOT NULL,
 title TEXT NOT NULL, description TEXT NOT NULL, target INTEGER NOT NULL CHECK(target BETWEEN 1 AND 1000000000),
 xp INTEGER NOT NULL CHECK(xp BETWEEN 0 AND 10000), hidden INTEGER NOT NULL CHECK(hidden IN(0,1)),
 created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(product,achievement)
);
CREATE TABLE IF NOT EXISTS so_game_progress(
 user_id TEXT NOT NULL REFERENCES users(id), product TEXT NOT NULL, achievement TEXT NOT NULL,
 progress INTEGER NOT NULL CHECK(progress>=0), unlocked TEXT, updated TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(user_id,product,achievement),
 FOREIGN KEY(product,achievement) REFERENCES so_game_achievements(product,achievement)
);
CREATE TRIGGER IF NOT EXISTS so_game_achievement_immutable BEFORE UPDATE ON so_game_achievements
BEGIN SELECT RAISE(ABORT,'immutable_game_achievement'); END;
