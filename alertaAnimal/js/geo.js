import { map } from "./map.js";

export function locateUser(){

if(!navigator.geolocation) return;

navigator.geolocation.getCurrentPosition(position=>{

const lat = position.coords.latitude;
const lng = position.coords.longitude;

map.setView([lat,lng],15);

L.marker([lat,lng])
.addTo(map)
.bindPopup("Tu ubicación");

});

}