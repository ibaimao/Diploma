import catRoom from "./cat-room.jpg";

export function RoomIllustration() {
  return (
    <img
      className="room-illustration"
      src={catRoom}
      width={958}
      height={1282}
      alt="Кот в красной шапке и зелёном шарфе сидит у окна рядом с голубой миской."
    />
  );
}
