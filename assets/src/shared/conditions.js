/**
 * Evaluates the conditions of fields and steps. Mirrors src/Forms/Conditions.php: both
 * must give the same answer, because the server decides what is required and stored.
 *
 * Used by the form script and by the preview in the builder. No dependencies.
 */

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const NUMBER = /^-?[0-9]+(\.[0-9]+)?$/;

export const OPS_WITH_VALUE = [ 'is', 'is_not', 'contains', 'greater', 'less' ];

/**
 * Comparisons that make sense for a field type; none for fields without a value.
 *
 * @param {string} type Field type.
 * @return {string[]} Comparisons.
 */
export function opsFor( type ) {
	switch ( type ) {
		case 'number':
		case 'date':
		case 'time':
			return [ 'is', 'is_not', 'greater', 'less', 'filled', 'empty' ];
		case 'select':
		case 'radio':
			return [ 'is', 'is_not', 'filled', 'empty' ];
		case 'checkboxes':
			return [ 'contains', 'filled', 'empty' ];
		case 'consent':
			return [ 'filled', 'empty' ];
		case 'heading':
			return [];
		default:
			return [ 'is', 'is_not', 'contains', 'filled', 'empty' ];
	}
}

// Same patterns as Validator::url() and the time check on the server.
const SCHEME = /^[a-z][a-z0-9+.-]*:(?![0-9])/i;
const TIME_WITH_SECONDS =
	/^([01][0-9]|2[0-3]):([0-5][0-9])(:[0-5][0-9](\.[0-9]+)?)?$/;

/**
 * An answer the way the server stores it, for the types the server changes: a web address
 * gets https:// in front, a time loses its seconds. Conditions compare these, like PHP does.
 *
 * @param {string} type  Field type.
 * @param {string} value Trimmed answer.
 * @return {string} Clean answer.
 */
export function cleanAnswer( type, value ) {
	if ( type === 'url' && value !== '' && ! SCHEME.test( value ) ) {
		return `https://${ value }`;
	}
	if ( type === 'time' ) {
		const part = TIME_WITH_SECONDS.exec( value );
		return part ? `${ part[ 1 ] }:${ part[ 2 ] }` : value;
	}
	return value;
}

function asciiTrim( text ) {
	return String( text ).replace( /^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, '' );
}

function isEmpty( answer ) {
	return (
		answer === null ||
		answer === undefined ||
		answer === '' ||
		answer === false ||
		( Array.isArray( answer ) && answer.length === 0 )
	);
}

// -1, 0 or 1; null when the two cannot be compared.
function order( type, answer, target ) {
	if ( type === 'date' || type === 'time' ) {
		const pattern = type === 'date' ? DATE : TIME;
		if ( ! pattern.test( answer ) || ! pattern.test( target ) ) {
			return null;
		}
		if ( answer === target ) {
			return 0;
		}
		return answer > target ? 1 : -1;
	}
	const a = answer.replace( ',', '.' );
	const b = target.replace( ',', '.' );
	if ( ! NUMBER.test( a ) || ! NUMBER.test( b ) ) {
		return null;
	}
	return Math.sign( parseFloat( a ) - parseFloat( b ) );
}

/**
 * Whether one answer passes one comparison.
 *
 * @param {string}                  op     Comparison.
 * @param {string}                  type   Type of the field the answer belongs to.
 * @param {string|string[]|boolean} answer Answer ('' when the field is hidden).
 * @param {string}                  target Value of the rule.
 * @return {boolean} Whether it matches.
 */
export function matches( op, type, answer, target = '' ) {
	const empty = isEmpty( answer );
	switch ( op ) {
		case 'filled':
			return ! empty;
		case 'empty':
			return empty;
		case 'is_not':
			return ! matches( 'is', type, answer, target );
	}
	if ( empty ) {
		return false;
	}
	if ( Array.isArray( answer ) ) {
		return (
			( op === 'is' || op === 'contains' ) && answer.includes( target )
		);
	}
	// Only ASCII white space, as PHP's trim() on the server.
	const value = cleanAnswer( type, asciiTrim( answer ) );
	const wanted = asciiTrim( target );
	switch ( op ) {
		case 'is':
			if ( type === 'number' ) {
				return order( type, value, wanted ) === 0;
			}
			return type === 'select' || type === 'radio'
				? value === wanted
				: value.toLowerCase() === wanted.toLowerCase();
		case 'contains':
			return (
				wanted !== '' &&
				value.toLowerCase().includes( wanted.toLowerCase() )
			);
		case 'greater':
			return order( type, value, wanted ) === 1;
		case 'less':
			return order( type, value, wanted ) === -1;
	}
	return false;
}

/**
 * Whether a condition applies.
 *
 * @param {Object}   condition Condition: { mode, rules }.
 * @param {Function} answerOf  Returns [ type, answer ] for a rule.
 * @return {boolean} Whether the field or step is shown.
 */
export function applies( condition, answerOf ) {
	const rules = condition?.rules || [];
	if ( ! rules.length ) {
		return true;
	}
	const any = condition.mode === 'any';
	for ( const rule of rules ) {
		const [ type, answer ] = answerOf( rule );
		if ( matches( rule.op, type, answer, rule.value ) === any ) {
			return any;
		}
	}
	return ! any;
}

/**
 * Which fields and steps are shown, for fields in the builder's shape (rules point at field IDs).
 * Same order of evaluation as on the server: a step before its fields, a field after the ones
 * before it; a rule on a hidden field sees an empty answer.
 *
 * @param {Object[]}      fields  Fields in the order of the form.
 * @param {Object[]|null} steps   Steps of a form in steps, or null.
 * @param {Object}        answers Answers by field ID.
 * @return {{fields: Object, steps: Object}} Visibility by ID.
 */
export function visibility( fields, steps, answers ) {
	const types = Object.fromEntries(
		fields.map( ( field ) => [ field.id, field.type ] )
	);
	// Hidden fields are always sent, so their answer counts from the start, as on the server.
	const given = {};
	fields.forEach( ( field ) => {
		if ( field.type === 'hidden' ) {
			given[ field.id ] = answers[ field.id ] ?? '';
		}
	} );
	const answerOf = ( rule ) => [ types[ rule.field ], given[ rule.field ] ];
	const shown = { fields: {}, steps: {} };
	( steps || [] ).forEach( ( step ) => {
		shown.steps[ step.id ] = undefined;
	} );
	fields.forEach( ( field ) => {
		if ( steps && shown.steps[ field.step ] === undefined ) {
			const step = steps.find( ( item ) => item.id === field.step );
			shown.steps[ field.step ] = applies( step?.conditions, answerOf );
		}
		const visible =
			( ! steps || shown.steps[ field.step ] !== false ) &&
			applies( field.conditions, answerOf );
		shown.fields[ field.id ] = visible;
		if ( visible && field.type !== 'heading' ) {
			given[ field.id ] = answers[ field.id ] ?? '';
		}
	} );
	( steps || [] ).forEach( ( step ) => {
		if ( shown.steps[ step.id ] === undefined ) {
			shown.steps[ step.id ] = applies( step.conditions, answerOf );
		}
	} );
	return shown;
}
