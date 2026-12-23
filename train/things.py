"""Everything the AI knows. The names are the ones Google's doodle files use."""

# The animals people get asked to draw.
ANIMALS = [
    'horse', 'cat', 'elephant', 'giraffe', 'penguin', 'rabbit', 'snail', 'crab', 'octopus',
    'camel', 'fish', 'shark', 'butterfly', 'owl', 'pig', 'flamingo', 'spider', 'hedgehog',
    'crocodile', 'lion', 'bee', 'bat', 'kangaroo', 'monkey', 'sea turtle',
]

# What it might say when your halves go wrong. Animals that look like the ones above, such as
# a cow or a dolphin, are left out on purpose. The AI kept mixing them up, and "cow" is a boring
# way to lose. "Garden hose" isn't.
OTHER_THINGS = [
    'toilet', 'potato', 'pizza', 'scissors', 'light bulb', 'skull', 'umbrella', 'cactus',
    'banana', 'sock', 'shoe', 'teapot', 'couch', 'broccoli', 'hamburger', 'hot dog',
    'toothbrush', 'trombone', 'saxophone', 'bathtub', 'underwear', 'brain', 'tooth', 'peanut',
    'ceiling fan', 'dumbbell', 'washing machine', 'The Mona Lisa', 'hurricane', 'spreadsheet',
    'moustache', 'onion', 'pineapple', 'sandwich', 'birthday cake', 'helicopter', 'submarine',
    'tractor', 'bicycle', 'guitar', 'eyeglasses', 'snowman', 'flying saucer', 'garden hose',
    'stairs', 'cloud', 'mushroom', 'steak', 'bowtie', 'roller coaster', 'windmill', 'parachute',
    'stethoscope', 'suitcase', 'table', 'tent', 'toaster', 'squiggle', 'mermaid', 'dragon',
    'skateboard', 'nose', 'yoga', 'frying pan',
]

THINGS = ANIMALS + OTHER_THINGS
