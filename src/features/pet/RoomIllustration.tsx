import catRoom from "./cat-room.jpg";
import type { Item } from "../../shared/game";
import { Outfit } from "./PetArt";
import "./room.css";

export function RoomIllustration({ items }: { items: Item[] }) {
  return (
    <div className="room-viewport">
      <div className="room-scene">
        <img
          className="room-illustration"
          src={catRoom}
          width={958}
          height={1282}
          alt={
            items.length
              ? "Кот сидит у окна в уютной комнате."
              : "Кот в красной шапке и зелёном шарфе сидит у окна рядом с голубой миской."
          }
        />
        <Outfit items={items} />
      </div>
    </div>
  );
}
