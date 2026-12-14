import React, { useState } from 'react';
import { Play, Check } from 'lucide-react';
import { parseCleanVideoSource } from '../../types/course';

interface ProtectedVideoPlayerProps {
  videoUrl: string;
  title: string;
  subtitle?: string;
  watched?: boolean;
  onStartWatch?: () => void;
}

export const ProtectedVideoPlayer: React.FC<ProtectedVideoPlayerProps> = ({
  videoUrl,
  title,
  subtitle,
  watched,
  onStartWatch,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const source = parseCleanVideoSource(videoUrl);

  if (!source) {
    return null;
  }

  const handlePlay = () => {
    setIsPlaying(true);
    onStartWatch?.();
  };

  return (
    <div
      className="border border-[#D9D2C3] bg-[#FFFDF8] select-none"
      onContextMenu={(e) => e.preventDefault()}
      style={{ borderRadius: 4, fontFamily: "'Be Vietnam Pro', sans-serif" }}
    >
      <div className="px-4 py-3 border-b border-[#D9D2C3] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[14px] font-bold text-[#1F1D1A] truncate">
            {title || 'Video bài giảng'}
          </div>
          {subtitle && (
            <div className="text-[12.5px] text-[#6B655C] mt-0.5 truncate">{subtitle}</div>
          )}
        </div>
        {watched && (
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2F6B3F] shrink-0">
            <Check className="w-3.5 h-3.5" />
            Đã xem
          </span>
        )}
      </div>

      {!isPlaying ? (
        <div className="aspect-video w-full bg-[#1F1D1A] flex flex-col items-center justify-center p-6 text-center">
          <div className="text-[15px] font-bold text-[#FFFDF8] max-w-md">{title || 'Bài giảng'}</div>
          <button
            type="button"
            onClick={handlePlay}
            className="mt-4 px-5 py-2.5 bg-[#B4281F] hover:bg-[#961F17] text-[#FFFDF8] text-[13.5px] font-bold inline-flex items-center gap-2 cursor-pointer border-none"
            style={{ borderRadius: 4 }}
          >
            <Play className="w-4 h-4 fill-current" />
            Phát bài giảng
          </button>
        </div>
      ) : (
        <div className="relative aspect-video w-full bg-[#1F1D1A] overflow-hidden">
          {source.provider === 'direct' ? (
            <video
              src={source.embedUrl}
              controls
              controlsList="nodownload"
              onContextMenu={(e) => e.preventDefault()}
              className="w-full h-full object-contain"
              autoPlay
            />
          ) : (
            <>
              <iframe
                src={source.embedUrl}
                title={title || 'Bài giảng'}
                className="w-full h-full border-0"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="no-referrer"
              />
              {/* Che nút mở cửa sổ ngoài (pop-out) góc trên phải và thanh tiêu đề nguồn */}
              {source.provider === 'drive' && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 right-0 z-10"
                  style={{ width: 68, height: 60, background: 'transparent' }}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
              {source.provider === 'youtube' && (
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-0 right-0 z-10"
                  style={{ height: 52, background: 'transparent' }}
                  onClick={(e) => e.stopPropagation()}
                />
              )}
            </>
          )}
        </div>
      )}

      {source.provider === 'drive' && (
        <div className="px-4 py-2 border-t border-[#D9D2C3] bg-[#F4F0E8] text-[12px] text-[#6B655C]">
          Lưu ý: Nếu khung phát yêu cầu quyền truy cập, vui lòng đăng nhập đúng tài khoản Gmail đã đăng ký khóa học trên trình duyệt này.
        </div>
      )}
    </div>
  );
};
