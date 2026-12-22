import { useEffect, useState } from "react";
import { getCourt } from "../services/courtService";
import PhotoGallery from "./PhotoGallery";

// Nơi gọi phải truyền key={courtId} để đổi sân là bỏ hẳn ảnh của sân trước.
// Khối ảnh luôn cao bằng nhau (ảnh 4:3 và một hàng thumbnail giữ chỗ) ở mọi trạng thái,
// để đổi sân không làm lưới khung giờ bên dưới nhảy.
export default function CourtPhotos({ courtId, courtName, facilityPhotos, facilityName }) {
  const [result, setResult] = useState({ status: "loading", photos: [] });
  const hasFacilityPhotos = facilityPhotos?.length > 0;

  useEffect(() => {
    let cancelled = false;
    getCourt(courtId)
      .then((res) => {
        if (!cancelled) setResult({ status: "ready", photos: res.data?.photos ?? [] });
      })
      .catch(() => {
        if (!cancelled) setResult({ status: "error", photos: [] });
      });
    return () => { cancelled = true; };
  }, [courtId]);

  const { status, photos } = result;

  if (status === "loading") {
    // Cơ sở không có ảnh thì thường sân cũng không có: không hiện skeleton
    // để khối ảnh không chiếm chỗ rồi biến mất.
    if (!hasFacilityPhotos) return null;
    return (
      <div className="gallery gallery--compact" aria-busy="true" aria-label="Đang tải ảnh sân">
        <div className="skel gallery__main" />
        <div className="gallery__thumbs" aria-hidden="true" />
      </div>
    );
  }

  if (photos.length > 0) return <PhotoGallery compact photos={photos} name={courtName} />;
  if (!hasFacilityPhotos) return null;

  // Lỗi tải thì không biết sân có ảnh hay không, nên chỉ ghi đây là ảnh cơ sở.
  const note = status === "error" ? "Ảnh cơ sở" : "Ảnh cơ sở · sân chưa có ảnh riêng";
  return <PhotoGallery compact photos={facilityPhotos} name={facilityName} note={note} />;
}
