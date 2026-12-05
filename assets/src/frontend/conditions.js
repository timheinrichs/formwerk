/**
 * Shows and hides fields and steps by their conditions while someone fills in the form.
 *
 * The server prints every field, with a sentence that says when it is needed; this script
 * hides those sentences and the fields that do not apply. Hidden fields are disabled, so
 * they are neither sent nor checked by the browser. The server applies the same rules.
 */
import { applies } from '../shared/conditions';

const OFF = 'data-formwerk-off';

function parse( element ) {
	try {
		return JSON.parse( element.dataset.formwerkIf );
	} catch ( error ) {
		return null;
	}
}

/**
 * The answer a field gives right now; '' when it is hidden.
 *
 * @param {HTMLFormElement} form Form.
 * @param {string}          name Field name.
 * @param {string}          type Field type.
 * @return {string|string[]|boolean} Answer.
 */
function answerOf( form, name, type ) {
	const field = form.querySelector(
		`[data-formwerk-name="${ window.CSS.escape( name ) }"]`
	);
	if ( ! field || field.closest( `[${ OFF }]` ) ) {
		return '';
	}
	const controls = [ ...field.querySelectorAll( 'input, select, textarea' ) ];
	switch ( type ) {
		case 'checkboxes':
			return controls
				.filter( ( control ) => control.checked )
				.map( ( control ) => control.value );
		case 'consent':
			return Boolean( controls[ 0 ]?.checked );
		case 'radio':
			return controls.find( ( control ) => control.checked )?.value || '';
		default:
			return controls[ 0 ]?.value || '';
	}
}

/**
 * Sets up the conditions of a form.
 *
 * @param {HTMLFormElement} form            Form.
 * @param {Object}          helpers         Functions shared with the form script.
 * @param {Function}        helpers.clear   Removes the errors of the given field names.
 * @param {Function}        helpers.changed Called after every evaluation; may return a sentence to announce.
 * @return {Function|null} Evaluates again; null when the form has no conditions.
 */
export function setupConditions( form, { clear, changed } ) {
	if ( ! form.querySelector( '[data-formwerk-if]' ) ) {
		return null;
	}
	// The sentences "Only needed if …" are for the form without the script. Hidden, and no
	// longer read out as the description of their field or step.
	form.querySelectorAll( '[data-formwerk-condition-hint]' ).forEach(
		( hint ) => {
			hint.hidden = true;
			form.querySelectorAll( '[aria-describedby]' ).forEach(
				( element ) => {
					const ids = element
						.getAttribute( 'aria-describedby' )
						.split( ' ' )
						.filter( ( id ) => id && id !== hint.id );
					if ( ids.length ) {
						element.setAttribute(
							'aria-describedby',
							ids.join( ' ' )
						);
					} else {
						element.removeAttribute( 'aria-describedby' );
					}
				}
			);
		}
	);
	// A shown field is required again in the usual way, so it gets the usual mark.
	form.querySelectorAll( '[data-formwerk-required-if]' ).forEach(
		( mark ) => {
			mark.hidden = false;
		}
	);

	// A polite live region: newly shown fields are announced, focus stays where it is.
	const live = document.createElement( 'p' );
	live.className = 'formwerk-form__live';
	live.setAttribute( 'aria-live', 'polite' );
	form.append( live );
	let pending = 0;
	// Emptied first, so the same sentence is read out again when it comes back.
	const say = ( message ) => {
		live.textContent = '';
		window.clearTimeout( pending );
		if ( message ) {
			pending = window.setTimeout( () => {
				live.textContent = message;
			}, 100 );
		}
	};

	const rules = new Map();
	form.querySelectorAll( '[data-formwerk-if]' ).forEach( ( element ) =>
		rules.set( element, parse( element ) )
	);

	const evaluate = ( announce ) => {
		const shown = [];
		const hidden = [];
		// Steps come before their fields and sources before what depends on them, so one
		// pass in the order of the page sees every answer already decided.
		form.querySelectorAll( '.formwerk-step, .formwerk-field' ).forEach(
			( element ) => {
				// Hidden fields never depend on answers and always stay invisible.
				if ( element.classList.contains( 'formwerk-field--hidden' ) ) {
					return;
				}
				const isStep = element.classList.contains( 'formwerk-step' );
				const condition = rules.get( element );
				const inHiddenStep =
					! isStep &&
					Boolean( element.closest( `.formwerk-step[${ OFF }]` ) );
				const off =
					inHiddenStep ||
					( condition
						? ! applies( condition, ( rule ) => [
								rule.type,
								answerOf( form, rule.name, rule.type ),
						  ] )
						: false );
				if ( isStep ) {
					// The step navigation decides which step is visible.
					element.toggleAttribute( OFF, off );
					return;
				}
				const was = element.hasAttribute( OFF );
				element.toggleAttribute( OFF, off );
				element.hidden = off;
				element
					.querySelectorAll( 'input, select, textarea' )
					.forEach( ( control ) => {
						control.disabled = off;
					} );
				const name = element.dataset.formwerkName;
				if ( off && ! was && name ) {
					hidden.push( name );
				}
				if ( ! off && was && condition ) {
					const label = element.querySelector(
						'.formwerk-field__label, .formwerk-field__heading, label'
					);
					shown.push(
						( label?.firstChild?.textContent || '' ).replace(
							/[\s.:!?]+$/,
							''
						)
					);
				}
			}
		);
		if ( hidden.length ) {
			clear( hidden );
		}
		const messages = [];
		if ( shown.length && form.dataset.formwerkShown ) {
			messages.push(
				form.dataset.formwerkShown.replace( '%s', () =>
					shown.filter( Boolean ).join( ', ' )
				)
			);
		}
		const stepMessage = changed();
		if ( stepMessage ) {
			messages.push( stepMessage );
		}
		if ( announce && ( messages.length || hidden.length ) ) {
			say( messages.join( ' ' ) );
		}
	};

	form.addEventListener( 'input', () => evaluate( true ) );
	form.addEventListener( 'change', () => evaluate( true ) );
	evaluate( false );

	return () => evaluate( false );
}
