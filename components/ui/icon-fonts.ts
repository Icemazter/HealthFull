import createIconSet from '@expo/vector-icons/createIconSet';

import communityGlyphs from '@/assets/fonts/MaterialCommunityIcons.glyphs.json';
import materialGlyphs from '@/assets/fonts/MaterialIcons.glyphs.json';

// Only the icons the app uses: see scripts/build-icon-fonts.py to add one
export const MaterialCommunityIcons = createIconSet(
  communityGlyphs,
  'hf-community-icons',
  require('@/assets/fonts/MaterialCommunityIcons.subset.ttf'),
);

export const MaterialIcons = createIconSet(
  materialGlyphs,
  'hf-material-icons',
  require('@/assets/fonts/MaterialIcons.subset.ttf'),
);
