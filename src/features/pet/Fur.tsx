import { useId } from "react";
import catRoom from "./cat-room.jpg";

// The only silhouette, traced in the coordinates of the supplied 958 × 1282
// illustration. Product previews use the very same cutout as the room.
const tail =
  "M199 873C168 888 159 838 179 815C213 768 157 748 120 772C71 808 88 881 118 918C137 943 177 935 200 920Z";
const body =
  "M269 784C265 831 245 821 215 845C172 877 160 953 178 1011L190 1046Q181 1084 206 1085Q241 1092 282 1085Q306 1082 294 1044L326 1036C335 1060 338 1091 364 1091Q396 1093 423 1089L438 1084C488 1084 515 1081 492 1035Q477 1026 484 1013C502 975 532 904 528 863C521 836 498 827 491 755Z";
const head =
  "M182 690C120 627 102 559 216 574Q256 517 329 510Q354 504 391 510C423 477 432 453 456 461C481 467 477 491 514 596C534 637 560 669 542 710C524 761 419 801 303 795Q201 795 182 690Z";
const ears =
  "M148 605Q158 580 233 603Q205 646 196 680Q145 636 148 605M401 535C431 501 441 451 462 489Q480 515 474 558Q440 540 401 535";
const eyes =
  "M274 683C274 662 291 646 312 646C333 646 348 661 348 684C348 705 332 721 311 721C290 721 274 705 274 683M421 634C421 613 438 596 459 596C480 596 494 613 494 634C494 655 480 671 458 671C437 671 421 655 421 634";
const whiskers =
  "M270 744Q234 762 202 788M287 752Q260 780 237 812M301 755Q285 791 258 823M509 660Q550 646 590 645M521 674Q546 670 578 676M518 688L566 698";
const palette: Record<string, string[]> = {
  ginger: ["#ef9542", "#d66f30", "#fff0d4"],
  silver: ["#c8c0bc", "#948f95", "#fff8ec"],
  smoke: ["#827778", "#554c50", "#b8aaa1"],
  cream: ["#ffe1b3", "#f3c58c", "#fff6e2"],
  tuxedo: ["#544a49", "#3b3436", "#fff9ef"],
  tabby: ["#cb9870", "#925d42", "#ffe6c6"],
};

function Markings({ art }: { art: string }) {
  const [fur, spot, bib] = palette[art];
  const id = useId();
  const striped = art === "tabby" || art === "ginger";
  return (
    <>
      <defs>
        <clipPath id={id + "-body"}>
          <path d={body} />
        </clipPath>
        <clipPath id={id + "-head"}>
          <path d={head} />
        </clipPath>
      </defs>
      <path d={tail} fill={fur} />
      <path d="M75 854C105 804 157 797 172 847L206 733H74Z" fill={bib} />
      <path
        d="M123 927Q110 878 162 863Q176 876 194 876L185 935L127 943Z"
        fill={spot}
      />
      <g clipPath={`url(#${id}-body)`}>
        <path d={body} fill={bib} />
        <path
          d="M153 873L264 807C250 876 328 958 226 998Q187 1021 156 1008ZM528 777C444 788 429 851 506 875C531 885 536 931 462 972Q430 1004 491 1021L569 895Z"
          fill={fur}
        />
        <path
          d="M191 875C180 903 219 912 248 881Q265 864 266 809Q209 836 191 875ZM518 927C473 960 447 989 470 1010Q481 1017 496 1010L534 928Z"
          fill={spot}
        />
        <path
          d="M423 1007Q413 1033 418 1039Q440 1064 426 1089L439 1082Q443 1064 426 1035Z"
          fill="#6e4937"
          opacity=".34"
        />
        <path
          d="M250 784L264 814Q313 814 391 793Q439 793 502 783L507 745Z"
          fill="#6e4937"
          opacity=".29"
        />
        {striped && (
          <path
            fill={spot}
            d="M155 904Q285 922 162 937L157 943Q267 966 161 968ZM464 810Q516 823 537 803L534 791L467 793Z"
          />
        )}
      </g>
      <g clipPath={`url(#${id}-head)`}>
        <path d={head} fill={fur} />
        <path
          d="M323 500Q358 573 424 626L555 720L547 446L408 429Z"
          fill={striped ? fur : spot}
        />
        <path
          d="M174 715C290 814 375 666 338 535Q385 624 497 670Q538 691 539 716C489 831 201 849 174 715Z"
          fill={bib}
        />
        {striped && (
          <path
            fill={spot}
            d="M267 527Q344 626 298 506L304 502Q388 614 342 490L350 492Q428 592 388 493L307 478ZM167 697Q267 711 179 719L172 719ZM509 581Q464 626 530 608L516 574Z"
          />
        )}
      </g>
    </>
  );
}

export function Fur({ art }: { art: string }) {
  const id = useId();
  if (art !== "standard" && !palette[art]) return null;
  return (
    <>
      <defs>
        <clipPath id={id}>
          <path d={tail} />
          <path d={body} />
          <path d={head} />
        </clipPath>
        <clipPath id={id + "-face"}>
          <path d={ears} />
          <path d={eyes} />
          <path d="M379 675Q400 655 413 662L409 683Q423 709 433 681Q445 677 438 692Q428 712 407 697Q393 724 374 710Q370 701 379 702Q398 719 402 686Q377 682 379 675Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        {art !== "standard" && <Markings art={art} />}
        <image
          href={catRoom}
          width="958"
          height="1282"
          clipPath={art === "standard" ? undefined : `url(#${id}-face)`}
        />
      </g>
      <path
        d={whiskers}
        stroke="#aa5632"
        fill="none"
        strokeLinecap="round"
        strokeWidth="7.5"
      />
    </>
  );
}

export function StandardBowl() {
  const id = useId();
  return (
    <>
      <clipPath id={id}>
        <path d="M598 1087C608 996 900 998 919 1083L945 1171C928 1272 597 1277 578 1178Z" />
      </clipPath>
      <image
        href={catRoom}
        width="958"
        height="1282"
        clipPath={`url(#${id})`}
      />
    </>
  );
}
