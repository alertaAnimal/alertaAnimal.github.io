import { initMap,map }
from "./map.js";

import { db }
from "./firebase.js";

import {
collection,
addDoc
}
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

let selectedLat = null;
let selectedLng = null;
let tempMarker = null;

initMap();

map.on("click",(e)=>{

selectedLat = e.latlng.lat;
selectedLng = e.latlng.lng;

if(tempMarker){

map.removeLayer(tempMarker);

}

tempMarker =
L.marker([selectedLat,selectedLng])
.addTo(map);

});

document
.getElementById("publishBtn")
.addEventListener("click", async ()=>{

const description =
document.getElementById("description").value;

if(!selectedLat){

alert("Selecciona ubicación en el mapa");

return;

}

const report = {

description: description,
lat: selectedLat,
lng: selectedLng,
timestamp: Date.now()

};

try{

await addDoc(
collection(db,"reports"),
report
);

alert("Reporte publicado");

window.location.href = "index.html";

}
catch(error){

console.error(error);

alert("Error publicando reporte");

}

});