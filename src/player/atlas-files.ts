import {chart} from './atlas-data.ts';

// One inexpensive contact sheet for the scrapbook, never a texture in the 3D world.
export const postcardIds=Object.keys(chart.list).sort();
export const postcardColumns=5;
export const postcardFile="atlas/postcards.webp";

// One inventory for Electron, browser bundles and the independent stroll.
const {columns,rows}=chart.spec;
export const chartLayers=['far','town',...Array.from({length:rows*columns},
 (_,i)=>'d'+Math.floor(i/columns)+i%columns)].map(name=>'atlas/'+name+'.webp');
export const illustratedLayers=[...chartLayers,postcardFile];
