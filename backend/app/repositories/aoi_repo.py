from app.models.area_of_interest import AreaOfInterest


class AOIRepository:
    @staticmethod
    def create(db, project_id: int, name: str, geojson: str, area_sqkm: float) -> AreaOfInterest:
        aoi = AreaOfInterest(project_id=project_id, name=name, geojson=geojson, area_sqkm=area_sqkm)
        db.add(aoi)
        db.commit()
        db.refresh(aoi)
        return aoi

    @staticmethod
    def get_for_project(db, project_id: int, area_id: int) -> AreaOfInterest | None:
        return (
            db.query(AreaOfInterest)
            .filter(AreaOfInterest.id == area_id, AreaOfInterest.project_id == project_id)
            .first()
        )

    @staticmethod
    def list_for_project(db, project_id: int) -> list[AreaOfInterest]:
        return db.query(AreaOfInterest).filter(AreaOfInterest.project_id == project_id).all()
