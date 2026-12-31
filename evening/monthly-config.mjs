import {app} from './evening-firebase.mjs';
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js';
export const auth=getAuth(app),track='evening';
export const watch=fn=>onAuthStateChanged(auth,fn),login=()=>signInWithPopup(auth,new GoogleAuthProvider());
const callable=httpsCallable(getFunctions(app,'asia-northeast3'),'eveningRepsMonthlyCollections',{timeout:120000});
export const call=async data=>(await callable(data)).data;
