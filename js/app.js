import { initMap,map }
from "./map.js";

import { locateUser }
from "./geo.js";

import { db }
from "./firebase.js";

import {
collection,
getDocs
}
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

async function loadReports(){

const snapshot =
await getDocs(collection(db,"reports"));

snapshot.forEach(doc=>{

const data = doc.data();

L.marker([data.lat,data.lng])
.addTo(map)
.bindPopup(data.description);

});

}

window.onload = async ()=>{

initMap();

locateUser();

await loadReports();

};