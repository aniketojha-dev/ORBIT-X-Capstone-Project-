"""A database created before migrations existed must upgrade in place."""
import sqlite3

from alembic import command
from sqlalchemy import create_engine, inspect

from app.core import database


def test_legacy_database_is_stamped_and_upgraded(tmp_path, monkeypatch):
    url = f"sqlite:///{(tmp_path / 'legacy.db').as_posix()}"
    cfg = database._alembic_config()
    cfg.set_main_option("sqlalchemy.url", url)
    command.upgrade(cfg, "0001_initial")
    con = sqlite3.connect(tmp_path / "legacy.db")
    con.execute("DROP TABLE alembic_version")  # looks like an old create_all database
    con.execute("INSERT INTO users (email, name, password_hash) VALUES ('a@b.co', 'a', 'x')")
    con.commit()
    con.close()

    engine = create_engine(url)
    monkeypatch.setattr(database, "engine", engine)
    monkeypatch.setattr(database, "DATABASE_URL", url)
    database.init_db()

    cols = {c["name"] for c in inspect(engine).get_columns("analyses")}
    assert {"attempts", "heartbeat_at", "worker_id", "before_scene_date"} <= cols
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT count(*) FROM users").scalar() == 1


def test_every_migration_rolls_back_and_reapplies(tmp_path):
    # Rolling back a release must be able to undo its schema change, and the
    # schema must come back identical when the release is applied again.
    url = f"sqlite:///{(tmp_path / 'rollback.db').as_posix()}"
    cfg = database._alembic_config()
    cfg.set_main_option("sqlalchemy.url", url)

    def schema():
        insp = inspect(create_engine(url))
        return {t: sorted(c["name"] for c in insp.get_columns(t)) for t in insp.get_table_names()}

    command.upgrade(cfg, "head")
    full = schema()
    command.downgrade(cfg, "-1")
    assert "token_version" not in schema()["users"]
    command.downgrade(cfg, "base")
    assert set(schema()) <= {"alembic_version"}
    command.upgrade(cfg, "head")
    assert schema() == full
