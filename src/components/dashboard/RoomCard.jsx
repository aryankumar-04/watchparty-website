import React from 'react'

export default function RoomCard({ room, onClick }) {
  return (
    <div
      onClick={onClick}
      className="listingCard_H33Co relative bg-transparent rounded-[12px] cursor-pointer group flex flex-col select-none"
    >
      {/* Top: Banner Image (16:9, clean, no badge, no gradient fade) */}
      <div className="relative w-full aspect-[16/9] overflow-hidden rounded-t-[12px] border border-[hsla(0,0%,100%,0.04)] border-b-0 bg-black/40">
        <img
          src={room.bannerUrl}
          alt={room.name}
          className="thumbnail_1i3zK w-full h-full object-cover group-hover:brightness-110 transition-[filter] duration-150"
        />
      </div>

      {/* Bottom: Room Info Surface #1e1f25 */}
      <div className="topSection_JA_PG relative p-4 bg-[#1e1f25] group-hover:bg-[#25272f] border border-[hsla(0,0%,100%,0.04)] border-t-0 rounded-b-[8px] transition-colors duration-150 flex items-center overflow-hidden">
        {/* Room avatar (52px) */}
        <div className="w-[52px] h-[52px] rounded-full overflow-hidden mr-4 shrink-0 pointer-events-none bg-[#2a2b33]">
          <img
            src={room.avatarUrl || '/assets/icons/room-avatar.png'}
            alt="Room Avatar"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Room Name and Owner */}
        <div className="flex flex-col min-w-0 flex-1 overflow-hidden">
          <h3 className="roomName_1rmdz text-white font-semibold text-[16px] mb-2 truncate">
            {room.name}
          </h3>

          <div className="roomOwner_13dAE flex items-center max-w-[calc(100%-16px)] text-[14px] text-[hsla(0,0%,100%,0.66)]">
            <img
              src={room.owner?.avatarUrl || '/assets/icons/avatar-mute-shadow.png'}
              alt={room.owner?.name || 'Mute Shadow'}
              className="w-[24px] h-[24px] rounded-full object-cover shrink-0"
            />
            <span className="text_3Lkyg ml-1.5 text-[14px] font-normal text-[hsla(0,0%,100%,0.66)] truncate">
              {room.owner?.name || 'Mute Shadow'}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
