import test from "node:test";
import assert from "node:assert/strict";
import { tokenDistanceInSpaces } from "../module/mechanics/square-range.js";

const token=(cells,elevation=0)=>({center:{x:10,y:15},document:{elevation,getOccupiedGridSpaceOffsets:()=>cells}});

test("book square range uses nearest occupied cell and diagonals count once",()=>{
 const grid={isSquare:true};
 assert.equal(tokenDistanceInSpaces(grid,token([{i:0,j:0},{i:0,j:1}]),token([{i:1,j:2}])),1);
 assert.equal(tokenDistanceInSpaces(grid,token([{i:4,j:1}]),token([{i:1,j:1}])),3);
});
test("different elevations use native Foundry 13 grid measurement in scene units",()=>{
 const grid={isSquare:true,distance:5,measurePath:([a,b])=>({distance:b.elevation-a.elevation})};
 assert.equal(tokenDistanceInSpaces(grid,token([{i:1,j:1}]),token([{i:1,j:1}],10)),2);
});
test("unsupported scenes preserve manual distance handling",()=>{
 assert.equal(tokenDistanceInSpaces({isGridless:true},token([]),token([])),null);
 assert.equal(tokenDistanceInSpaces({isSquare:true},token([]),null),null);
});
