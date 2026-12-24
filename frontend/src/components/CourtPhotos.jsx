import { useEffect, useState } from "react";
import { getCourt } from "../services/courtService";
import PhotoGallery from "./PhotoGallery";

// Đổi courtId thì result vẫn là của sân trước cho tới khi tải xong (result.courtId !== courtId
// là đang tải), nhờ vậy lúc tải biết sân trước có hiện khối ảnh hay không.
// Khối ảnh luôn cao bằng nhau (ảnh 4:3 và một hàng thumbnail giữ chỗ) ở mọi trạng thái,
// để đổi sân không làm lưới khung giờ bên dưới nhảy.
export default function CourtPhotos({ courtId, courtName, facilityPhotos, facilityName }) {
  const [result, setResult] = useState({ courtId: null, status: "loading", photos: [] });
  const hasFacilityPhotos = facilityPhotos?.length > 0;

  useEffect(() => {
    let cancelled = false;
    getCourt(courtId)
      .then((res) => {
        if (!cancelled) setResult({ courtId, status: "ready", photos: res.data?.photos ?? [] });
      })
      .catch(() => {
        if (!cancelled) setResult({ courtId, status: "error", photos: [] });
      });
    return () => { cancelled = true; };
  }, [courtId]);

  if (result.courtId !== courtId) {
    // Giữ chỗ khi đang có khối ảnh (ảnh cơ sở hoặc ảnh của sân trước), để khối ảnh
    // không biến mất rồi hiện lại. Không có gì để hiện thì cũng không hiện skeleton.
    if (!hasFacilityPhotos && result.photos.length === 0) return null;
    return (
      <div className="gallery gallery--compact" aria-busy="true" aria-label="Đang tải ảnh sân">
        <div className="skel gallery__main" />
        <div className="gallery__thumbs" aria-hidden="true" />
      </div>
    );
  }

  const { status, photos } = result;
  // key: sân mới thì gallery về ảnh đầu, không giữ chỉ số ảnh của sân trước
  if (photos.length > 0) return <PhotoGallery key={courtId} compact photos={photos} name={courtName} />;
  if (!hasFacilityPhotos) return null;

  // Lỗi tải thì không biết sân có ảnh hay không, nên chỉ ghi đây là ảnh cơ sở.
  const note = status === "error" ? "Ảnh cơ sở" : "Ảnh cơ sở · sân chưa có ảnh riêng";
  return <PhotoGallery key={courtId} compact photos={facilityPhotos} name={facilityName} note={note} />;
}
