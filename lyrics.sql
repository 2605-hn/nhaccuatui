-- MY SOUND · Synced Lyrics
-- Bảng RIÊNG để lưu lời. KHÔNG sửa/xoá bảng playlists và tracks.
-- Chạy 1 lần trong Supabase → SQL Editor. Đổi email nếu OWNER trong js/app.js là email khác.

create table if not exists lyrics (
  track_id   uuid primary key references tracks(id) on delete cascade,
  content    text not null,          -- nội dung LRC / Enhanced LRC / lời thường
  source     text,                   -- LRCLIB, File xxx.lrc, Nhập tay...
  updated_at timestamptz default now()
);

alter table lyrics enable row level security;

-- Ai đã đăng nhập đều xem được lời
create policy "xem lyrics" on lyrics for select to authenticated using (true);

-- Chỉ chủ thư viện được thêm / sửa / xoá lời
create policy "chu lyrics" on lyrics for all to authenticated
  using      ((auth.jwt() ->> 'email') = 'huunghiaz2605@gmail.com')
  with check ((auth.jwt() ->> 'email') = 'huunghiaz2605@gmail.com');
