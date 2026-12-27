// The answer key: one tested bench for every challenge, and more for extra stars.
// Each piece carries the reason it goes where it does. tests/lens-bench.test.mjs
// checks that every bench here passes.
import { PARTS } from './catalog.js';

const at = (key, x, y, a, why, extra = {}) => ({ ...PARTS[key], key, x, y, a, why, ...extra });

export const ANSWERS = {
  "star-spot": [
    { label: "Answer", idea: "One lens, at its focal length from the screen.", parts: [
      at('L200', 442, 0, 0, "The +200 sits about 200 mm before the screen. Parallel starlight comes together one focal length behind a lens, so the rays cross right on the screen."),
    ] },
    { label: "★ Smaller dot", idea: "The same place, with a flat-backed lens turned the right way round.", parts: [
      at('L200p', 443, 0, 0, "The flat-backed +200, curved face towards the star. Both faces then share the bending, so the outer rays land with the inner ones. Press Turn round and watch the dot grow."),
    ] },
  ],
  "projector": [
    { label: "Answer", idea: "One lens makes a 3× picture when the screen is three times as far from it as the slide is.", parts: [
      at('L150', 278, 0, 0, "The +150 sits about 200 mm from the slide and 600 mm from the screen. 600 ÷ 200 is the 3× you see."),
      at('stop', 270, 0, 0, "The iris stop trims the outer rays, which focus short and smear the picture.", { open: 30 }),
    ] },
    { label: "★ Right way up", idea: "Two lenses flip the picture twice.", parts: [
      at('L75', 225, 0, 0, "The first +75 makes an upside-down copy of the slide in mid-air."),
      at('L75', 464, 0, 0, "The second +75 projects that copy, flipping it back. Its position is the fussy one."),
      at('stop', 215, 0, 0, "A narrow stop keeps two lenses’ blur under control, at the cost of light.", { open: 8 }),
    ] },
  ],
  "magnifier": [
    { label: "Answer", idea: "Hold the lens one focal length from the stamp.", parts: [
      at('L50', 346, 0, 0, "The +50 sits just under 50 mm from the stamp, so light leaves it almost parallel and your eye can relax. 250 ÷ 50 is about 5×."),
      at('eye', 375, 0, 0, "The eye goes just behind the lens. It has plenty of room to move."),
    ] },
    { label: "★ 8×", idea: "A shorter focal length magnifies more.", parts: [
      at('L25', 325, 0, 0, "The +25 sits about 25 mm from the stamp: 250 ÷ 25 is about 10×. This one is fussy, within a millimeter or two."),
      at('eye', 348, 0, 0, "The eye goes close behind it."),
    ] },
  ],
  "kepler": [
    { label: "Answer", idea: "Two lenses spaced by the sum of their focal lengths: 400 + 50 = 450 mm.", parts: [
      at('L400', 101, 0, 0, "The +400 gathers light and makes a small picture 400 mm behind itself."),
      at('L50', 550, 0, 0, "The +50 magnifies that picture from 50 mm behind it. 400 ÷ 50 = 8×. Move this one to focus."),
      at('eye', 590, 0, 0, "The eye sits behind the eyepiece, where the beam is narrowest."),
    ] },
    { label: "★ Shorter", idea: "A shorter front lens and a stronger eyepiece: 300 + 25 = 325 mm.", parts: [
      at('L300', 101, 0, 0, "The +300 is the front lens. 300 ÷ 25 = 12×."),
      at('L25', 426, 0, 0, "The +25 is the eyepiece. Focus is fussy here: under a millimeter."),
      at('eye', 449, 0, 0, "Your eye."),
      at('stop', 92, 0, 0, "The stop cuts the blur that the stronger eyepiece would magnify.", { open: 33 }),
    ] },
    { label: "★ Crisper", idea: "The first telescope, with its front lens narrowed.", parts: [
      at('L400', 101, 0, 0, "The +400, as before."),
      at('L50', 550, 0, 0, "The +50 eyepiece, 450 mm behind it."),
      at('eye', 591, 0, 0, "Your eye."),
      at('stop', 90, 0, 0, "A 40 mm opening drops the outer rays, the worst focused ones. Less light, sharper view.", { open: 40 }),
    ] },
  ],
  "exam-six": [
    { label: "Answer", idea: "Pick two focal lengths in a 6 to 1 ratio: 300 and 50.", parts: [
      at('L300', 100, 0, 0, "The +300 gathers light and makes a picture 300 mm behind itself."),
      at('L50', 449, 0, 0, "The +50 sits 50 mm past that picture, about 350 mm from the front lens. 300 ÷ 50 = 6."),
      at('eye', 489, 0, 0, "Your eye."),
    ] },
  ],
  "exam-five": [
    { label: "Answer", idea: "A hollow eyepiece keeps it upright: 250 ÷ 50 = 5.", parts: [
      at('L250', 100, 0, 0, "The +250 starts to bring the light to a point 250 mm behind it."),
      at('N50', 299, 0, 0, "The −50 catches it 50 mm before that point. 250 − 50 = 200 mm of tube."),
      at('eye', 311, 0, 0, "Keep your eye close to the hollow lens."),
    ] },
  ],
  "galileo": [
    { label: "Answer", idea: "Spacing is the difference of the focal lengths: 250 − 80 = 170 mm.", parts: [
      at('L250', 101, 0, 0, "The +250 starts to bring the light to a point 250 mm behind it."),
      at('N80', 271, 0, 0, "The −80 catches it 80 mm before that point and straightens it out. Nothing crosses, so the view stays upright."),
      at('eye', 283, 0, 0, "Keep your eye close to the hollow lens for the widest view."),
    ] },
  ],
  "erector": [
    { label: "Answer", idea: "A telescope with a flipping lens in the middle.", parts: [
      at('L300', 101, 0, 0, "The +300 makes an upside-down picture 300 mm behind it."),
      at('L50', 504, 0, 0, "This +50 sits 100 mm (two focal lengths) past that picture and remakes it 100 mm further on, the right way up."),
      at('L50', 650, 0, 0, "The last +50 is the eyepiece, 50 mm past the new picture. 300 ÷ 50 = 6×."),
      at('eye', 690, 0, 0, "Your eye."),
    ] },
    { label: "★ Wider view", idea: "The same telescope with a “field lens” at the first picture.", parts: [
      at('L300', 101, 0, 0, "The +300, as before."),
      at('L50', 506, 0, 0, "The flipping lens."),
      at('L50', 653, 0, 0, "The eyepiece."),
      at('eye', 697, 0, 0, "Your eye."),
      at('L75', 400, 0, 0, "The +75 sits right at the first picture. It barely changes the focus, but bends the edge rays back into the next lens, so you see more sky."),
    ] },
  ],
  "periscope": [
    { label: "Answer", idea: "Two parallel mirrors at 45°.", parts: [
      at('flat', 560, 110, 45, "The high mirror catches light above the wall and turns it straight down."),
      at('flat', 560, -90, 225, "The low mirror turns it towards your eye. The second bounce undoes the flip of the first."),
    ] },
    { label: "★ Magnifying", idea: "A short spyglass folded into the periscope.", parts: [
      at('flat', 560, 110, 45, "The high mirror, turned 45°."),
      at('flat', 560, -90, 225, "The low mirror. Place it exactly: the eyepiece is right beside it."),
      at('L200', 560, 50, -90, "The +200 lies flat in the vertical part, so the light passes through it on the way down."),
      at('N50', 570.4, -90, 0, "The −50 sits 150 mm of light path after it (200 − 50). 200 ÷ 50 = 4×."),
    ] },
  ],
  "rainbow": [
    { label: "Answer", idea: "A crown lens and a flint lens cancel each other’s color spread.", parts: [
      at('C173', 100.5, 0, 0, "The +173 crown does the focusing."),
      at('F305', 108, 0, 0, "The −305 flint sits right behind it, almost touching. It undoes the crown’s color spread and only part of its focusing, leaving about +400."),
      at('L50', 527, 0, 0, "The +50 eyepiece, about 420 mm further on. Move this one to focus."),
      at('eye', 566, 0, 0, "Your eye."),
    ] },
    { label: "★ Crisper", idea: "The same, with a narrower opening.", parts: [
      at('C173', 100, 0, 0, "The +173 crown."),
      at('F305', 108, 0, 0, "The −305 flint."),
      at('L50', 527, 0, 0, "The +50 eyepiece."),
      at('eye', 567, 0, 0, "Your eye."),
      at('stop', 90, 0, 0, "A 30 mm opening trades light for sharpness.", { open: 30 }),
    ] },
  ],
  "newton": [
    { label: "Answer", idea: "A parabolic dish, a small flat mirror, and an eyepiece out to the side.", parts: [
      at('dishP', 800, 0, 0, "Dish A, the parabola, at the far right. Its focus is 450 mm in front of it."),
      at('flatS', 450, 0, 225, "The small flat mirror sits 350 mm from the dish, turned 45°, and sends the light up before it comes to a point."),
      at('L25', 450, 125.6, 90, "The +25 eyepiece, turned 90°, sits 25 mm past the focus, which is now above the tube. 450 ÷ 25 = 18×."),
      at('eye', 450, 145.6, 90, "Your eye, turned the same way, just above."),
    ] },
  ],
  "pocket": [
    { label: "Answer (folded)", idea: "The light path goes right, up, then back left, so a 300 mm telescope fits in about 200 mm.", parts: [
      at('L300', 101, 0, 0, "The +300 front lens."),
      at('flat', 270, 0, -45, "This mirror turns the light up, 170 mm after the lens."),
      at('flat', 270, 80, 45, "This one turns it back to the left, 80 mm higher."),
      at('L25', 194, 80, 0, "The +25 eyepiece faces the returning light. 300 ÷ 25 = 12×. All three of these need placing within a millimeter."),
      at('eye', 169, 80, 180, "Your eye, turned round to look right."),
      at('stop', 97, 0, 0, "A stop in front keeps it sharp.", { open: 33 }),
    ] },
    { label: "★ Two mirrors (Cassegrain)", idea: "A holed dish and a bulging mirror make a 600 mm focal length in 200 mm.", parts: [
      at('holed', 300, 0, 0, "The holed dish faces the sky at the back."),
      at('bulge', 160, 0, 180, "The bulging mirror faces it, 140 mm in front, and throws the light back through the hole. This spacing is very fussy."),
      at('L25', 365, 0, 0, "The +25 eyepiece sits behind the hole. 600 ÷ 25 = 24×."),
      at('eye', 391, 0, 0, "Your eye."),
    ] },
  ],
  "microscope": [
    { label: "Answer", idea: "A projector followed by a magnifier.", parts: [
      at('L16', 218, 0, 0, "The tiny +16 sits about 18 mm from the speck, just beyond its focal length, and throws a big picture far behind it. Even 0.1 mm matters."),
      at('L25', 404, 0, 0, "The +25 magnifies that picture."),
      at('eye', 433, 0, 0, "Your eye."),
      at('stop', 222, 0, 0, "A 3 mm stop just behind the tiny lens removes the blurry outer rays.", { open: 3 }),
    ] },
    { label: "★ Right way up", idea: "A third lens flips the picture back.", parts: [
      at('L16', 218, 0, 0, "The tiny +16, placed exactly as before."),
      at('L50', 485, 0, 0, "The +50 takes the first picture and remakes it further on, the right way up."),
      at('L25', 609, 0, 0, "The +25 magnifies the new picture."),
      at('eye', 644, 0, 0, "Your eye."),
      at('stop', 233, 0, 0, "A narrower stop keeps it sharp.", { open: 2.5 }),
    ] },
  ],
};
