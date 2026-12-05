import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { visibility } from '../../shared/conditions';
import { hasOptions } from './types';

// Controls keep what is typed, so conditions can react to it.
function Field( { field, value, onChange } ) {
	const classes = `formwerk-field formwerk-field--${
		field.type
	} formwerk-field--${ field.width || 'full' }`;
	const id = `formwerk-preview-${ field.id }`;
	const required = field.required && (
		<span className="formwerk-field__required">
			{ ' ' }
			{ __( '(required)', 'formwerk' ) }
		</span>
	);
	const help = field.help && (
		<p className="formwerk-field__help">{ field.help }</p>
	);
	const options = field.options.filter( ( option ) => option.trim() );

	if ( field.type === 'heading' ) {
		return (
			<div className={ classes }>
				{ field.label && (
					<h3 className="formwerk-field__heading">{ field.label }</h3>
				) }
				{ field.content && (
					<p className="formwerk-field__text">{ field.content }</p>
				) }
			</div>
		);
	}

	if ( field.type === 'hidden' ) {
		// Invisible on the website; here a quiet line, so it is clear what is sent along.
		return (
			<p
				className={ `${ classes } formwerk-hint formwerk-preview__hidden` }
			>
				{ sprintf(
					/* translators: 1: label of a hidden field, 2: its value. */
					__( 'Hidden field “%1$s”: %2$s', 'formwerk' ),
					field.label,
					value || __( '(empty)', 'formwerk' )
				) }
			</p>
		);
	}

	if ( field.type === 'consent' ) {
		return (
			<div className={ classes }>
				<div className="formwerk-field__option">
					<input
						type="checkbox"
						id={ id }
						checked={ Boolean( value ) }
						onChange={ ( event ) =>
							onChange( event.target.checked )
						}
					/>
					<label htmlFor={ id }>
						{ field.label }
						{ required }
					</label>
				</div>
				{ help }
			</div>
		);
	}

	if ( field.type === 'radio' || field.type === 'checkboxes' ) {
		return (
			<fieldset className={ classes }>
				<legend className="formwerk-field__label">
					{ field.label }
					{ required }
				</legend>
				{ help }
				{ options.map( ( option, index ) => (
					<div className="formwerk-field__option" key={ index }>
						<input
							type={
								field.type === 'radio' ? 'radio' : 'checkbox'
							}
							id={ `${ id }-${ index }` }
							name={ id }
							value={ option }
							checked={
								field.type === 'radio'
									? value === option
									: Array.isArray( value ) &&
									  value.includes( option )
							}
							onChange={ ( event ) => {
								if ( field.type === 'radio' ) {
									onChange( option );
									return;
								}
								const chosen = Array.isArray( value )
									? value
									: [];
								onChange(
									event.target.checked
										? [ ...chosen, option ]
										: chosen.filter(
												( item ) => item !== option
										  )
								);
							} }
						/>
						<label htmlFor={ `${ id }-${ index }` }>
							{ option }
						</label>
					</div>
				) ) }
			</fieldset>
		);
	}

	let control;
	if ( field.type === 'textarea' ) {
		control = (
			<textarea
				id={ id }
				rows={ 4 }
				placeholder={ field.placeholder }
				value={ value || '' }
				onChange={ ( event ) => onChange( event.target.value ) }
			/>
		);
	} else if ( hasOptions( field.type ) ) {
		control = (
			<select
				id={ id }
				value={ value || '' }
				onChange={ ( event ) => onChange( event.target.value ) }
			>
				<option value="">{ __( 'Please choose', 'formwerk' ) }</option>
				{ options.map( ( option, index ) => (
					<option key={ index }>{ option }</option>
				) ) }
			</select>
		);
	} else {
		control = (
			<input
				id={ id }
				type={
					[ 'email', 'tel', 'url', 'date', 'time' ].includes(
						field.type
					)
						? field.type
						: 'text'
				}
				placeholder={ field.placeholder }
				value={ value || '' }
				onChange={ ( event ) => onChange( event.target.value ) }
			/>
		);
	}

	return (
		<div className={ classes }>
			<label className="formwerk-field__label" htmlFor={ id }>
				{ field.label }
				{ required }
			</label>
			{ help }
			{ control }
		</div>
	);
}

// Shows the fields the way visitors get them. Uses the same markup and layout
// rules as the real form; fonts and colours on the website come from its theme.
// A form in steps shows one step at a time with working Back and Next.
export default function Preview( {
	fields,
	steps = null,
	messages,
	submitLabel,
} ) {
	// The step shown, by ID: steps before it may come and go with the answers.
	const [ current, setCurrent ] = useState( null );
	const [ typed, setAnswers ] = useState( {} );
	if ( fields.length === 0 ) {
		return null;
	}
	// Fields start with their default value, as on the website.
	const answers = { ...typed };
	fields.forEach( ( field ) => {
		if ( answers[ field.id ] === undefined && field.default ) {
			answers[ field.id ] = field.default;
		}
	} );
	const inSteps = Array.isArray( steps ) && steps.length > 1;
	// Steps and fields that conditions hide are left out, as on the website.
	const visible = visibility( fields, inSteps ? steps : null, answers );
	const active = inSteps
		? steps.filter( ( item ) => visible.steps[ item.id ] !== false )
		: [];
	if ( inSteps && ! active.length ) {
		// Possible while a condition is being built: every step hides itself.
		return (
			<section
				className="formwerk-preview"
				aria-label={ __( 'Preview', 'formwerk' ) }
			>
				<h3 className="formwerk-preview__title">
					{ __( 'Preview', 'formwerk' ) }
				</h3>
				<p className="formwerk-hint">
					{ __(
						'With these answers no step would be shown. Check the conditions of the steps.',
						'formwerk'
					) }
				</p>
			</section>
		);
	}
	let index = inSteps
		? active.findIndex( ( item ) => item.id === current )
		: 0;
	if ( inSteps && index < 0 ) {
		// The step shown was hidden: show the nearest one before it.
		const position = steps.findIndex( ( item ) => item.id === current );
		index = Math.max(
			0,
			active.filter( ( item ) => steps.indexOf( item ) < position )
				.length - 1
		);
	}
	const step = inSteps ? active[ index ] : null;
	const shown = fields.filter(
		( field ) =>
			visible.fields[ field.id ] !== false &&
			( ! inSteps || field.step === step.id )
	);
	const last = ! inSteps || index === active.length - 1;
	const answer = ( id ) => ( value ) =>
		setAnswers( ( given ) => ( { ...given, [ id ]: value } ) );

	return (
		<section
			className="formwerk-preview"
			aria-label={ __( 'Preview', 'formwerk' ) }
		>
			<h3 className="formwerk-preview__title">
				{ __( 'Preview', 'formwerk' ) }
			</h3>
			<p className="formwerk-hint">
				{ __(
					'Layout and wording as visitors see them. Fonts and colours follow your website. You can type here to try it; nothing is sent.',
					'formwerk'
				) }
			</p>
			<div className="formwerk-form formwerk-preview__form">
				{ inSteps && (
					<p className="formwerk-steps__label" aria-live="polite">
						{ sprintf(
							/* translators: 1: number of the current step, 2: number of steps, 3: title of the step. */
							__( 'Step %1$s of %2$s: %3$s', 'formwerk' ),
							index + 1,
							active.length,
							step.title ||
								sprintf(
									/* translators: %d: number of the step. */
									__( 'Step %d', 'formwerk' ),
									steps.indexOf( step ) + 1
								)
						) }
					</p>
				) }
				<div className="formwerk-form__fields">
					{ shown.map( ( field ) => (
						<Field
							key={ field.id }
							field={ field }
							value={ answers[ field.id ] }
							onChange={ answer( field.id ) }
						/>
					) ) }
				</div>
				<div className="formwerk-form__actions">
					{ inSteps && index > 0 && (
						<button
							type="button"
							className="button"
							onClick={ () =>
								setCurrent( active[ index - 1 ].id )
							}
						>
							{ messages?.back || __( 'Back', 'formwerk' ) }
						</button>
					) }
					{ last ? (
						<button
							type="button"
							className="button formwerk-form__submit"
						>
							{ submitLabel }
						</button>
					) : (
						<button
							type="button"
							className="button button-primary"
							onClick={ () =>
								setCurrent( active[ index + 1 ].id )
							}
						>
							{ messages?.next || __( 'Next', 'formwerk' ) }
						</button>
					) }
				</div>
			</div>
		</section>
	);
}
