// What the two kinds of pictures of raster exhibits, in grid-picture.js and sampled-picture.js,
// have in common. A picture is finished or in the making. The compositor and the planners use:
//   request          the exhibit, options and palette that it shows
//   frame, canvas    where it lies in the plane, and its pixels
//   purpose          'target' for the view at rest, 'preview', 'ahead' or 'around'
//   grain            how much coarser it looks than its pixels are, because of noise
//   covers(rect)     whether all pixels of a rectangle are there
//   working          whether it is still being computed
//   born, use        when it was first on display, and how much it adds, kept by the compositor
//   onChange()       called when there is more of it; onError(error) when it has failed

let lastPicture = 0;

// A number that tells the jobs of a picture from those of others.
export const nextNumber = () => ++lastPicture;

export function createSurface(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D unavailable');
  return { canvas, context };
}

// Browsers free the memory of a canvas late unless it is made empty.
export function release(canvas) {
  if (canvas) canvas.width = canvas.height = 0;
}

// What all jobs of a picture have in common. `sizes` are its viewHeight and dot.
export const describe = ({ name, options, palette }, { view, scale, width, height }, sizes) => ({
  name, options, palette, view, scale, width, height, ...sizes,
});
