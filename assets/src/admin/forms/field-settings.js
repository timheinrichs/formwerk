import { speak } from '@wordpress/a11y';
import {
	SelectControl,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { createInterpolateElement, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import ConditionsEditor, { sourcesFor } from './conditions-editor';
import { WIDTHS } from './layout';
import {
	AUTOCOMPLETE_OPTIONS,
	RESERVED_PARAMS,
	canPrefill,
	hasOptions,
	hasValue,
	typeLabel,
} from './types';

const controlProps = {
	__nextHasNoMarginBottom: true,
	__next40pxDefaultSize: true,
};

const WIDTH_LABELS = () => ( {
	full: __( '100 %', 'formwerk' ),
	half: __( '50 %', 'formwerk' ),
	third: __( '33 %', 'formwerk' ),
	quarter: __( '25 %', 'formwerk' ),
} );

// A row of four choices that look like a toggle group, built from radio buttons:
// arrow keys move between them, and screen readers announce "1 of 4".
function WidthChoice( { id, value, onChange } ) {
	const labels = WIDTH_LABELS();
	return (
		<fieldset
			className="formwerk-width"
			aria-describedby={ `${ id }-help` }
		>
			<legend className="formwerk-width__legend">
				{ __( 'Width', 'formwerk' ) }
			</legend>
			<div className="formwerk-width__options">
				{ WIDTHS.map( ( width ) => (
					<label
						key={ width }
						htmlFor={ `${ id }-${ width }` }
						className={ `formwerk-width__option${
							value === width ? ' is-checked' : ''
						}` }
					>
						<input
							type="radio"
							name={ id }
							id={ `${ id }-${ width }` }
							value={ width }
							checked={ value === width }
							onChange={ () => onChange( width ) }
						/>
						<span>{ labels[ width ] }</span>
					</label>
				) ) }
			</div>
			<p className="formwerk-width__help" id={ `${ id }-help` }>
				{ __(
					'Fields follow each other in rows; a field that no longer fits starts the next row. On small screens every field takes the full width.',
					'formwerk'
				) }
			</p>
		</fieldset>
	);
}

// The default of a choice field follows its option: renamed with it, emptied when the
// option is removed or lines are added or removed. `before` are the options of the last
// version without an empty line, so a line can be cleared and typed anew.
function followDefault( value, before, after ) {
	if ( ! value || after.includes( value ) ) {
		return value || '';
	}
	const index = before.indexOf( value );
	if ( index < 0 || before.length !== after.length ) {
		return '';
	}
	return after[ index ].trim() === '' ? value : after[ index ];
}

// Value a field starts with, and whether the address of the page may set it.
function PrefillSettings( { field, error, errorHelp, formId, onChange } ) {
	const id = `formwerk-field-${ field.id }-default`;
	const set = ( key ) => ( value ) =>
		onChange( { ...field, [ key ]: value } );
	const invalid = error?.code === 'default_invalid';
	const isHidden = field.type === 'hidden';
	let help = __(
		'Optional. The field starts with this answer; visitors can change it.',
		'formwerk'
	);
	if ( invalid ) {
		help = errorHelp( error.message );
	} else if ( isHidden ) {
		help = __(
			'Sent with every submission, unless the shortcode, the block or the page address gives another value.',
			'formwerk'
		);
	}
	const common = {
		...controlProps,
		id,
		label: isHidden
			? __( 'Value', 'formwerk' )
			: __( 'Default value', 'formwerk' ),
		value: field.default || '',
		onChange: set( 'default' ),
		className: invalid ? 'formwerk-has-error' : undefined,
		'aria-invalid': invalid ? 'true' : undefined,
		help,
	};

	let control;
	if ( hasOptions( field.type ) ) {
		control = (
			<SelectControl
				{ ...common }
				options={ [
					{ value: '', label: __( 'None', 'formwerk' ) },
					// While its option is being retyped, the default is still shown.
					...( field.default &&
					! field.options.includes( field.default )
						? [ { value: field.default, label: field.default } ]
						: [] ),
					...field.options
						.filter( ( option ) => option.trim() )
						.map( ( option ) => ( {
							value: option,
							label: option,
						} ) ),
				] }
			/>
		);
	} else if ( field.type === 'textarea' ) {
		control = <TextareaControl { ...common } rows={ 3 } />;
	} else {
		control = (
			<TextControl
				{ ...common }
				type={
					[ 'date', 'time', 'email', 'url' ].includes( field.type )
						? field.type
						: 'text'
				}
				inputMode={ field.type === 'number' ? 'decimal' : undefined }
			/>
		);
	}

	const name = field.name;
	const reserved = RESERVED_PARAMS.includes( name );
	const prefillError = error?.code === 'prefill_reserved';
	let prefillHelp = __(
		'Links can fill in this field. The name to use in the address appears here once the form is saved.',
		'formwerk'
	);
	if ( prefillError ) {
		prefillHelp = errorHelp( error.message );
	} else if ( reserved ) {
		prefillHelp = sprintf(
			/* translators: %s: field name, like "name". */
			__(
				'Not possible for this field: WordPress itself reads “%s” from page addresses. The shortcode and the block can still fill it in.',
				'formwerk'
			),
			name
		);
	} else if ( name ) {
		prefillHelp = createInterpolateElement(
			sprintf(
				/* translators: %s: example end of a page address, like ?course=value */
				__(
					'Links can fill in this field: add <code>%s</code> to the address of the page. Does not work if JavaScript is switched off in the browser.',
					'formwerk'
				),
				`?${ name }=${ __( 'value', 'formwerk' ) }`
			),
			{ code: <code className="formwerk-code-nowrap" /> }
		);
	}
	return (
		<>
			{ ! isHidden && (
				<h3 className="formwerk-field-settings__section">
					{ __( 'Fill in advance', 'formwerk' ) }
				</h3>
			) }
			{ control }
			{ /* The wrapper carries the ID errors jump to; the toggle keeps its own, which its label points at. */ }
			<div id={ `formwerk-field-${ field.id }-prefill` }>
				<ToggleControl
					__nextHasNoMarginBottom
					label={ __(
						'Take the value from the page address',
						'formwerk'
					) }
					checked={ Boolean( field.prefill ) }
					// Stays possible to switch off, for forms that have it on already.
					disabled={ reserved && ! field.prefill }
					onChange={ set( 'prefill' ) }
					className={
						prefillError ? 'formwerk-has-error' : undefined
					}
					help={ prefillHelp }
				/>
			</div>
			{ name && (
				<p className="formwerk-hint">
					{ __(
						'On a page, the shortcode can set the value too:',
						'formwerk'
					) }{ ' ' }
					<code className="formwerk-code-nowrap">{ `[formwerk id="${
						formId > 0 ? formId : '…'
					}" ${ name }="${ __( 'value', 'formwerk' ) }"]` }</code>
				</p>
			) }
		</>
	);
}

export default function FieldSettings( {
	field,
	error,
	steps = null,
	fields = [],
	formId = 0,
	onChange,
} ) {
	// Options of the last version without an empty line, for the default to follow.
	const lastOptions = useRef( null );
	if ( field && lastOptions.current?.id !== field.id ) {
		lastOptions.current = { id: field.id, options: field.options };
	}
	if ( ! field ) {
		return (
			<p className="formwerk-intro">
				{ __(
					'Select a field in the list to change its settings.',
					'formwerk'
				) }
			</p>
		);
	}

	const set = ( key ) => ( value ) =>
		onChange( { ...field, [ key ]: value } );
	const isChoice = hasOptions( field.type );
	const isHidden = field.type === 'hidden';
	const isText = [
		'text',
		'email',
		'tel',
		'url',
		'number',
		'textarea',
	].includes( field.type );
	// A hidden field has a value but nothing to see, so nothing visitors could fill in.
	const isVisibleInput = hasValue( field.type ) && ! isHidden;
	const labelError = error?.code === 'label_required';
	const optionsError = error?.code === 'options_required';
	const conditionError = error?.code?.startsWith( 'condition_' )
		? error.message
		: '';

	const errorHelp = ( message ) => (
		<span className="formwerk-field-error">
			<span>
				{ __( 'Error:', 'formwerk' ) } { message }
			</span>
		</span>
	);

	let requiredHelp = __(
		'The form can only be sent when this field is filled in.',
		'formwerk'
	);
	if ( field.type === 'consent' ) {
		requiredHelp = __(
			'The form can only be sent when the box is ticked.',
			'formwerk'
		);
	} else if ( isChoice ) {
		requiredHelp = __(
			'The form can only be sent when an option is chosen.',
			'formwerk'
		);
	}

	let labelHelp;
	if ( field.type === 'consent' ) {
		labelHelp = __(
			'The sentence visitors agree to, shown next to the checkbox.',
			'formwerk'
		);
	} else if ( isHidden ) {
		labelHelp =
			steps && steps.length > 1
				? __(
						'Visitors do not see this field. The label names the value in emails, submissions and the CSV export. It always belongs to step 1, so its value is always sent.',
						'formwerk'
				  )
				: __(
						'Visitors do not see this field. The label names the value in emails, submissions and the CSV export.',
						'formwerk'
				  );
	} else if ( field.type === 'heading' ) {
		labelHelp = __(
			'Shown as a heading between the fields. May stay empty if you only need the text below.',
			'formwerk'
		);
	}

	return (
		<div className="formwerk-fields formwerk-field-settings">
			<p className="formwerk-field-settings__type">
				{ typeLabel( field.type ) }
			</p>
			<TextControl
				{ ...controlProps }
				id={ `formwerk-field-${ field.id }-label` }
				label={
					field.type === 'heading'
						? __( 'Heading', 'formwerk' )
						: __( 'Label', 'formwerk' )
				}
				value={ field.label }
				onChange={ set( 'label' ) }
				className={ labelError ? 'formwerk-has-error' : undefined }
				aria-invalid={ labelError ? 'true' : undefined }
				help={ labelError ? errorHelp( error.message ) : labelHelp }
			/>
			{ field.type === 'heading' && (
				<TextareaControl
					{ ...controlProps }
					label={ __( 'Text', 'formwerk' ) }
					value={ field.content }
					onChange={ set( 'content' ) }
					help={ __(
						'Optional note for visitors, for example how to fill in the following fields.',
						'formwerk'
					) }
					rows={ 4 }
				/>
			) }
			{ isChoice && (
				<TextareaControl
					{ ...controlProps }
					id={ `formwerk-field-${ field.id }-options` }
					label={ __( 'Options', 'formwerk' ) }
					value={ field.options.join( '\n' ) }
					onChange={ ( value ) => {
						const options = value.split( '\n' );
						const before = lastOptions.current.options;
						const next = followDefault(
							field.default,
							before,
							options
						);
						if ( options.every( ( option ) => option.trim() ) ) {
							lastOptions.current = { id: field.id, options };
						}
						if ( field.default && ! next ) {
							speak(
								sprintf(
									/* translators: %s: removed default value. */
									__(
										'The default value “%s” no longer exists and was removed.',
										'formwerk'
									),
									field.default
								)
							);
						}
						onChange( { ...field, options, default: next } );
					} }
					className={
						optionsError ? 'formwerk-has-error' : undefined
					}
					aria-invalid={ optionsError ? 'true' : undefined }
					help={
						optionsError
							? errorHelp( error.message )
							: __( 'One option per line.', 'formwerk' )
					}
					rows={ 5 }
				/>
			) }
			{ isHidden && (
				<PrefillSettings
					field={ field }
					error={ error }
					errorHelp={ errorHelp }
					formId={ formId }
					onChange={ onChange }
				/>
			) }
			{ isVisibleInput && (
				<ToggleControl
					__nextHasNoMarginBottom
					label={ __( 'Required', 'formwerk' ) }
					checked={ field.required }
					onChange={ set( 'required' ) }
					help={ requiredHelp }
				/>
			) }
			{ isVisibleInput && (
				<TextControl
					{ ...controlProps }
					label={ __( 'Help text', 'formwerk' ) }
					value={ field.help }
					onChange={ set( 'help' ) }
					help={ __(
						'Optional. Shown between label and field, for example what the answer is used for.',
						'formwerk'
					) }
				/>
			) }
			{ isText && (
				<TextControl
					{ ...controlProps }
					label={ __( 'Example in the empty field', 'formwerk' ) }
					value={ field.placeholder }
					onChange={ set( 'placeholder' ) }
					help={ __(
						'Optional. Disappears when someone starts typing, so do not put instructions here.',
						'formwerk'
					) }
				/>
			) }
			{ steps && steps.length > 1 && ! isHidden && (
				<SelectControl
					{ ...controlProps }
					label={ __( 'Step', 'formwerk' ) }
					value={ field.step }
					onChange={ ( step ) => {
						onChange( { ...field, step } );
						speak(
							sprintf(
								/* translators: 1: field label, 2: step title. */
								__(
									'“%1$s” moved to step “%2$s”.',
									'formwerk'
								),
								field.label,
								steps.find( ( item ) => item.id === step )
									?.title ||
									sprintf(
										/* translators: %d: number of the step. */
										__( 'Step %d', 'formwerk' ),
										steps.findIndex(
											( item ) => item.id === step
										) + 1
									)
							)
						);
					} }
					options={ steps.map( ( step, index ) => ( {
						value: step.id,
						label: step.title
							? sprintf(
									/* translators: 1: number of the step, 2: step title. */
									__( 'Step %1$d: %2$s', 'formwerk' ),
									index + 1,
									step.title
							  )
							: sprintf(
									/* translators: %d: number of the step. */
									__( 'Step %d', 'formwerk' ),
									index + 1
							  ),
					} ) ) }
					help={ __(
						'The field moves to the end of that step. You can also drag it there.',
						'formwerk'
					) }
				/>
			) }
			{ ! isHidden && (
				<WidthChoice
					id={ `formwerk-field-${ field.id }-width` }
					value={ field.width || 'full' }
					onChange={ ( width ) => {
						onChange( { ...field, width } );
						speak(
							sprintf(
								/* translators: 1: field label, 2: width, e.g. "50 %". */
								__(
									'“%1$s” now has a width of %2$s.',
									'formwerk'
								),
								field.label,
								WIDTH_LABELS()[ width ]
							)
						);
					} }
				/>
			) }
			{ [ 'text', 'email', 'tel', 'url' ].includes( field.type ) && (
				<SelectControl
					{ ...controlProps }
					label={ __( 'Browser suggestion', 'formwerk' ) }
					value={ field.autocomplete }
					onChange={ set( 'autocomplete' ) }
					options={ AUTOCOMPLETE_OPTIONS }
					help={ __(
						'Lets browsers fill in the field with saved details of the visitor.',
						'formwerk'
					) }
				/>
			) }
			{ canPrefill( field.type ) && ! isHidden && (
				<PrefillSettings
					field={ field }
					error={ error }
					errorHelp={ errorHelp }
					formId={ formId }
					onChange={ onChange }
				/>
			) }
			{ ! isHidden && (
				<>
					<h3 className="formwerk-field-settings__section">
						{ __( 'Condition', 'formwerk' ) }
					</h3>
					<ConditionsEditor
						id={ `formwerk-field-${ field.id }-condition` }
						condition={ field.conditions }
						sources={ sourcesFor( fields, field ) }
						fields={ fields }
						error={ conditionError }
						onChange={ set( 'conditions' ) }
					/>
				</>
			) }
			{ hasValue( field.type ) && field.name && (
				<p className="formwerk-hint">
					{ __(
						'To put this answer into the email text, use:',
						'formwerk'
					) }{ ' ' }
					<code>{ `{field:${ field.name }}` }</code>
				</p>
			) }
		</div>
	);
}
