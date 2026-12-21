import { useEffect, useState } from "react";
import { getCourt } from "../services/courtService";
import PhotoGallery from "./PhotoGallery";

// Nơi gọi phải truyền key={courtId} để đổi sân là bỏ hẳn ảnh của sân trước.
export default function CourtPhotos({ courtId, courtName, facilityPhotos, facilityName }) {
  const [photos, setPhotos] = useState(null); // null = đang tải

  useEffect(() => {
    let cancelled = false;
    getCourt(courtId)
      .then((res) => { if (!cancelled) setPhotos(res.data?.photos ?? []); })
      .catch(() => { if (!cancelled) setPhotos([]); }); // lỗi thì coi như sân chưa có ảnh
    return () => { cancelled = true; };
  }, [courtId]);

  if (photos === null) {
    return (
      <div className="gallery gallery--compact" aria-busy="true" aria-label="Đang tải ảnh sân">
        <div className="skel gallery__main" />
      </div>
    );
  }
  if (photos.length > 0) return <PhotoGallery compact photos={photos} name={courtName} />;
  if (!facilityPhotos?.length) return null;
  return (
    <div>
      <PhotoGallery compact photos={facilityPhotos} name={facilityName} />
      <p className="muted small">Sân này chưa có ảnh riêng, đang hiện ảnh cơ sở.</p>
    </div>
  );
}