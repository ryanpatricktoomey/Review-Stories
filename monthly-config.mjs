import {initializeApp,getApps} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';
const app=getApps().find(a=>a.name==='[DEFAULT]')||initializeApp({apiKey:"AIzaSyAdBI_1FG1JnY-NAopcx6YnApNq7l7OcKA",authDomain:"review-stories-f251f.firebaseapp.com",projectId:"review-stories-f251f",storageBucket:"review-stories-f251f.firebasestorage.app",messagingSenderId:"974755614972",appId:"1:974755614972:web:3e21c5c7ccdfa5f9824779"});
export const auth=getAuth(app),track='day';
export const watch=fn=>onAuthStateChanged(auth,fn),login=()=>signInWithPopup(auth,new GoogleAuthProvider());
const callable=httpsCallable(getFunctions(app,'asia-northeast3'),'repsMonthlyCollections',{timeout:120000});
export const call=async data=>(await callable(data)).data;
