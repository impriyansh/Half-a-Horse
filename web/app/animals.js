// Every animal you can be asked to draw, and what each person gets.
//
// The left half is always the head end, so you don't both draw a tail. (You might anyway.)
// "fold" says where to put the two little marks on the fold, in paper units from the top. They
// sit where most people's lines cross the middle, so halves that start there join up.
// train/fold.py worked them out from thousands of real doodles.

export const ANIMALS = {
  'horse': { left: 'You get the head end.', right: 'You get the tail end.', fold: [86, 161] },
  'cat': { left: 'You get one ear, one eye and some whiskers.', right: 'You get the other ear, the other eye and more whiskers.', fold: [78, 230] },
  'elephant': { left: 'You get the trunk end.', right: 'You get the tail end.', fold: [44, 194] },
  'giraffe': { left: 'You get the head and the very long neck.', right: 'You get the tail end.', fold: [141, 194] },
  'penguin': { left: 'You get one wing and one foot.', right: 'You get the other wing and the other foot.', fold: [22, 224] },
  'rabbit': { left: 'You get one long ear and half the face.', right: 'You get the other ear and the rest of the face.', fold: [99, 231] },
  'snail': { left: 'You get the head and the start of the shell.', right: 'You get the rest of the shell.', fold: [49, 224] },
  'crab': { left: 'You get one claw and half the legs.', right: 'You get the other claw and the rest of the legs.', fold: [94, 193] },
  'octopus': { left: 'You get half the head and four arms.', right: 'You get the rest of the head and four arms.', fold: [26, 193] },
  'camel': { left: 'You get the head end and a hump.', right: 'You get the tail end. Maybe another hump.', fold: [71, 164] },
  'fish': { left: 'You get the face.', right: 'You get the tail.', fold: [71, 187] },
  'shark': { left: 'You get the teeth.', right: 'You get the tail.', fold: [80, 186] },
  'butterfly': { left: 'You get the wings on the left.', right: 'You get the wings on the right.', fold: [59, 217] },
  'owl': { left: 'You get one big eye and one wing.', right: 'You get the other big eye and the other wing.', fold: [29, 227] },
  'pig': { left: 'You get one ear, one eye and half the snout.', right: 'You get the other ear, the other eye and the rest of the snout.', fold: [59, 230] },
  'flamingo': { left: 'You get the head and the bendy neck.', right: 'You get the tail feathers.', fold: [83, 169] },
  'spider': { left: 'You get four legs and half a body.', right: 'You get four legs and half a body.', fold: [54, 183] },
  'hedgehog': { left: 'You get the little nose.', right: 'You get the spiky back end.', fold: [62, 210] },
  'crocodile': { left: 'You get the big jaws.', right: 'You get the long tail.', fold: [95, 158] },
  'lion': { left: 'You get one eye and half the mane.', right: 'You get the other eye and the rest of the mane.', fold: [35, 223] },
  'bee': { left: 'You get the face and the first stripes.', right: 'You get the stinger and more stripes.', fold: [53, 220] },
  'bat': { left: 'You get one wing and one ear.', right: 'You get the other wing and the other ear.', fold: [74, 188] },
  'kangaroo': { left: 'You get the head and the front paws.', right: 'You get the big tail.', fold: [72, 223] },
  'monkey': { left: 'You get one ear and half the face.', right: 'You get the other ear and the rest of the face.', fold: [38, 212] },
  'sea-turtle': { left: 'You get the head and a flipper.', right: 'You get the back flippers.', fold: [47, 196] },
};

// Links can't hold spaces, so a sea turtle is called "sea-turtle" in them.
for (const [id, animal] of Object.entries(ANIMALS)) animal.name = id.replace('-', ' ');

// Any animal except the one you just had.
export function anotherAnimal(than, random = Math.random) {
  const others = Object.keys(ANIMALS).filter((id) => id !== than);
  return others[Math.floor(random() * others.length)];
}
