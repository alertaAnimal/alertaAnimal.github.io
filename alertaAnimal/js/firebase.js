import { initializeApp }
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
getFirestore
}
from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {

apiKey: "AIzaSyAQjDb5_fIPq70ddrExNPjKU7XniMO8qpY",
authDomain: "rescate-animal-df7d5.firebaseapp.com",
projectId: "rescate-animal-df7d5",
storageBucket: "rescate-animal-df7d5.firebasestorage.app",
messagingSenderId: "1029172231626",
appId: "1:1029172231626:web:fc11ef50dde50908cfe333"

};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);