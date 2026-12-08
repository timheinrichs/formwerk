<?php
/**
 * Conditions that show or hide fields and steps.
 *
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Forms;

/**
 * A field or a step can depend on the answers given before it: "only show when ‘Course’ is
 * ‘Advanced’". A condition has rules and says whether all of them or at least one must apply.
 * Without rules, it always applies.
 *
 * A hidden field is never required and its answer is neither stored nor sent. A rule that
 * looks at a hidden field sees an empty answer.
 *
 * The same rules are evaluated by the form script (assets/src/shared/conditions.js); both
 * must give the same result.
 *
 * Pure logic: no WordPress functions.
 */
final class Conditions {

	public const OPS       = array( 'is', 'is_not', 'contains', 'filled', 'empty', 'greater', 'less' );
	public const MAX_RULES = 20;

	/**
	 * Comparisons that need a value to compare with.
	 */
	private const WITH_VALUE = array( 'is', 'is_not', 'contains', 'greater', 'less' );

	/**
	 * A condition that always applies.
	 *
	 * @return array{mode: string, rules: array<int, array{field: string, op: string, value: string}>}
	 */
	public static function none(): array {
		return array(
			'mode'  => 'all',
			'rules' => array(),
		);
	}

	/**
	 * Cleans a condition as sent by the builder. Rules with an unknown comparison or without a
	 * field are dropped; whether the field fits is checked by errors().
	 *
	 * @param mixed $raw Condition.
	 *
	 * @return array{mode: string, rules: array<int, array{field: string, op: string, value: string}>}
	 */
	public static function clean( $raw ): array {
		$condition = self::none();
		if ( ! is_array( $raw ) ) {
			return $condition;
		}
		$condition['mode'] = 'any' === ( $raw['mode'] ?? '' ) ? 'any' : 'all';
		foreach ( is_array( $raw['rules'] ?? null ) ? array_values( $raw['rules'] ) : array() as $rule ) {
			if ( ! is_array( $rule ) || count( $condition['rules'] ) >= self::MAX_RULES ) {
				continue;
			}
			$field = is_string( $rule['field'] ?? null ) ? (string) preg_replace( '/[^a-z0-9_-]/', '', strtolower( $rule['field'] ) ) : '';
			$op    = $rule['op'] ?? '';
			if ( '' === $field || ! is_string( $op ) || ! in_array( $op, self::OPS, true ) ) {
				continue;
			}
			$value                = is_scalar( $rule['value'] ?? null ) ? (string) $rule['value'] : '';
			$condition['rules'][] = array(
				'field' => $field,
				'op'    => $op,
				'value' => in_array( $op, self::WITH_VALUE, true ) ? mb_substr( trim( (string) preg_replace( '/[\x00-\x1F\x7F]+/', ' ', $value ) ), 0, 200 ) : '',
			);
		}

		return $condition;
	}

	/**
	 * Comparisons that make sense for a field type. Fields without a value offer none.
	 *
	 * @param string $type Field type.
	 *
	 * @return string[]
	 */
	public static function ops_for( string $type ): array {
		switch ( $type ) {
			case 'number':
			case 'date':
			case 'time':
				return array( 'is', 'is_not', 'greater', 'less', 'filled', 'empty' );
			case 'select':
			case 'radio':
				return array( 'is', 'is_not', 'filled', 'empty' );
			case 'checkboxes':
				return array( 'contains', 'filled', 'empty' );
			case 'consent':
				return array( 'filled', 'empty' );
		}

		return Schema::has_value( $type ) ? array( 'is', 'is_not', 'contains', 'filled', 'empty' ) : array();
	}

	/**
	 * Problems that keep a form from being saved: a rule looks at a field that is missing, has
	 * no answer or does not come before (in a form in steps: for a step, in an earlier step), or
	 * it compares in a way the field does not allow, or without a value.
	 *
	 * Rules only look backwards, so conditions can never depend on each other in a circle.
	 * Hidden fields are the exception: they have no condition themselves and are always sent,
	 * so any field may look at them, wherever they are in the list.
	 *
	 * @param array<int, array<string, mixed>> $fields   Normalised fields, in the order of the form.
	 * @param array<int, array<string, mixed>> $steps    Normalised steps.
	 * @param bool                             $in_steps Whether the form is shown in steps.
	 *
	 * @return array<int, array<string, mixed>> Errors in the shape of FormRepository::save().
	 */
	public static function errors( array $fields, array $steps, bool $in_steps ): array {
		$errors = array();
		$before = self::hidden_fields( $fields );
		$index  = array_flip( array_column( $steps, 'id' ) );
		foreach ( $fields as $field ) {
			$code = self::problem( $field['conditions'] ?? self::none(), $before );
			if ( '' !== $code ) {
				$errors[] = array(
					'path'  => 'fields',
					'field' => (string) $field['id'],
					'code'  => $code,
				);
			}
			$before[ (string) $field['id'] ] = $field;
		}

		if ( $in_steps ) {
			foreach ( $steps as $step ) {
				$earlier = array_filter(
					$fields,
					static fn( array $field ): bool => ( $index[ $field['step'] ] ?? PHP_INT_MAX ) < $index[ $step['id'] ]
				);
				$code    = self::problem( $step['conditions'] ?? self::none(), array_column( $earlier, null, 'id' ) + self::hidden_fields( $fields ) );
				if ( '' !== $code ) {
					$errors[] = array(
						'path' => 'steps',
						'step' => (string) $step['id'],
						'code' => $code,
					);
				}
			}
		}

		return $errors;
	}

	/**
	 * Which fields and steps are shown for these answers.
	 *
	 * @param array<int, array<string, mixed>> $fields   Normalised fields, in the order of the form.
	 * @param array<int, array<string, mixed>> $steps    Normalised steps.
	 * @param array<string, mixed>             $values   Cleaned answers by field name.
	 * @param bool                             $in_steps Whether the form is shown in steps.
	 *
	 * @return array{fields: array<string, bool>, steps: array<string, bool>} Visibility by ID.
	 */
	public static function visible( array $fields, array $steps, array $values, bool $in_steps ): array {
		$step_rules = array_column( $steps, 'conditions', 'id' );
		$shown      = array(
			'fields' => array(),
			'steps'  => array(),
		);
		// Hidden fields are always shown and sent, so their answer counts from the start.
		$answers = array();
		foreach ( self::hidden_fields( $fields ) as $id => $field ) {
			$answers[ $id ] = $values[ $field['name'] ] ?? '';
		}
		foreach ( $fields as $field ) {
			$step = (string) ( $field['step'] ?? '' );
			if ( $in_steps && ! isset( $shown['steps'][ $step ] ) ) {
				$shown['steps'][ $step ] = self::applies( $step_rules[ $step ] ?? self::none(), $fields, $answers );
			}
			$visible = ( ! $in_steps || $shown['steps'][ $step ] ) && self::applies( $field['conditions'] ?? self::none(), $fields, $answers );

			$shown['fields'][ (string) $field['id'] ] = $visible;
			if ( $visible && '' !== (string) $field['name'] ) {
				$answers[ (string) $field['id'] ] = $values[ $field['name'] ] ?? '';
			}
		}
		if ( $in_steps ) {
			// A step without fields is still decided by its own condition.
			foreach ( $steps as $step ) {
				if ( ! isset( $shown['steps'][ $step['id'] ] ) ) {
					$shown['steps'][ $step['id'] ] = self::applies( $step['conditions'] ?? self::none(), $fields, $answers );
				}
			}
		}

		return $shown;
	}

	/**
	 * The fields that are shown for these answers.
	 *
	 * @param array<string, mixed> $form   Form with 'fields', 'steps' and 'settings'.
	 * @param array<string, mixed> $values Cleaned answers by field name.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public static function shown_fields( array $form, array $values ): array {
		$in_steps = 'steps' === ( $form['settings']['type'] ?? '' ) && ! empty( $form['steps'] );
		$visible  = self::visible( $form['fields'], $form['steps'] ?? array(), $values, $in_steps )['fields'];

		return array_values( array_filter( $form['fields'], static fn( array $field ): bool => $visible[ $field['id'] ] ?? true ) );
	}

	/**
	 * The hidden fields of a form, by ID.
	 *
	 * @param array<int, array<string, mixed>> $fields Fields.
	 *
	 * @return array<string, array<string, mixed>>
	 */
	private static function hidden_fields( array $fields ): array {
		return array_column( array_filter( $fields, static fn( array $field ): bool => 'hidden' === ( $field['type'] ?? '' ) ), null, 'id' );
	}

	/**
	 * Whether a condition has rules.
	 *
	 * @param mixed $condition Condition.
	 */
	public static function is_set( $condition ): bool {
		return is_array( $condition ) && ! empty( $condition['rules'] );
	}

	/**
	 * Whether a condition applies to the answers of a whole submission, for example to decide
	 * who receives its email.
	 *
	 * @param array<string, mixed>             $condition Clean condition.
	 * @param array<int, array<string, mixed>> $fields    Fields of the form.
	 * @param array<string, mixed>             $values    Answers of the shown fields, by field name. A field
	 *                                                    hidden by a condition has no answer and counts as empty.
	 */
	public static function holds( array $condition, array $fields, array $values ): bool {
		$answers = array();
		foreach ( $fields as $field ) {
			$name = (string) ( $field['name'] ?? '' );
			if ( '' !== $name && array_key_exists( $name, $values ) ) {
				$answers[ (string) $field['id'] ] = $values[ $name ];
			}
		}

		return self::applies( $condition, $fields, $answers );
	}

	/**
	 * Whether a condition applies to the answers given so far.
	 *
	 * @param array<string, mixed>             $condition Clean condition.
	 * @param array<int, array<string, mixed>> $fields    Fields of the form.
	 * @param array<string, mixed>             $answers   Answers of the shown fields, by field ID.
	 */
	private static function applies( array $condition, array $fields, array $answers ): bool {
		if ( empty( $condition['rules'] ) ) {
			return true;
		}
		$types = array_column( $fields, 'type', 'id' );
		$any   = 'any' === $condition['mode'];
		foreach ( $condition['rules'] as $rule ) {
			$match = self::matches( (string) $rule['op'], (string) ( $types[ $rule['field'] ] ?? 'text' ), $answers[ $rule['field'] ] ?? '', (string) $rule['value'] );
			if ( $match === $any ) {
				return $any;
			}
		}

		return ! $any;
	}

	/**
	 * Whether one answer passes one comparison.
	 *
	 * @param string $op     Comparison.
	 * @param string $type   Type of the field the answer belongs to.
	 * @param mixed  $answer Cleaned answer ('' when the field is hidden).
	 * @param string $target Value of the rule.
	 */
	public static function matches( string $op, string $type, $answer, string $target ): bool {
		$empty = null === $answer || '' === $answer || array() === $answer || false === $answer;
		switch ( $op ) {
			case 'filled':
				return ! $empty;
			case 'empty':
				return $empty;
			case 'is_not':
				return ! self::matches( 'is', $type, $answer, $target );
		}
		if ( $empty ) {
			return false;
		}
		if ( is_array( $answer ) ) {
			// Checkboxes: the option is among the chosen ones.
			return in_array( $op, array( 'is', 'contains' ), true ) && in_array( $target, $answer, true );
		}
		$answer = is_scalar( $answer ) ? trim( (string) $answer ) : '';
		$target = trim( $target );

		switch ( $op ) {
			case 'is':
				if ( 'number' === $type ) {
					$order = self::order( $type, $answer, $target );
					return 0 === $order;
				}
				return in_array( $type, array( 'select', 'radio' ), true ) ? $answer === $target : mb_strtolower( $answer ) === mb_strtolower( $target );
			case 'contains':
				return '' !== $target && str_contains( mb_strtolower( $answer ), mb_strtolower( $target ) );
			case 'greater':
				return 1 === self::order( $type, $answer, $target );
			case 'less':
				return -1 === self::order( $type, $answer, $target );
		}

		return false;
	}

	/**
	 * Orders two numbers, two dates (YYYY-MM-DD) or two times (HH:MM); null when they cannot be compared.
	 *
	 * @param string $type   Field type.
	 * @param string $answer Answer.
	 * @param string $target Value of the rule.
	 */
	private static function order( string $type, string $answer, string $target ): ?int {
		if ( 'date' === $type ) {
			$date = '/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/';
			return 1 === preg_match( $date, $answer ) && 1 === preg_match( $date, $target ) ? strcmp( $answer, $target ) <=> 0 : null;
		}
		if ( 'time' === $type ) {
			$time = '/^([01][0-9]|2[0-3]):[0-5][0-9]$/';
			return 1 === preg_match( $time, $answer ) && 1 === preg_match( $time, $target ) ? strcmp( $answer, $target ) <=> 0 : null;
		}
		$number = '/^-?[0-9]+(\.[0-9]+)?$/';
		$answer = str_replace( ',', '.', $answer );
		$target = str_replace( ',', '.', $target );
		if ( 1 !== preg_match( $number, $answer ) || 1 !== preg_match( $number, $target ) ) {
			return null;
		}

		return (float) $answer <=> (float) $target;
	}

	/**
	 * The first problem of a condition, or ''.
	 *
	 * @param array<string, mixed>                $condition Clean condition.
	 * @param array<string, array<string, mixed>> $before    Fields the rules may look at, by ID.
	 */
	public static function problem( array $condition, array $before ): string {
		foreach ( $condition['rules'] as $rule ) {
			$source = $before[ $rule['field'] ] ?? null;
			if ( null === $source || ! Schema::has_value( (string) $source['type'] ) ) {
				return 'condition_source';
			}
			if ( ! in_array( $rule['op'], self::ops_for( (string) $source['type'] ), true ) ) {
				return 'condition_op';
			}
			if ( in_array( $rule['op'], self::WITH_VALUE, true ) ) {
				if ( '' === $rule['value'] ) {
					return 'condition_value';
				}
				if ( Schema::has_options( (string) $source['type'] ) && ! in_array( $rule['value'], $source['options'], true ) ) {
					return 'condition_option';
				}
				// Numbers, dates and times compare by value; a value of another kind could never match.
				$type = (string) $source['type'];
				if ( in_array( $type, array( 'number', 'date', 'time' ), true ) && null === self::order( $type, $rule['value'], $rule['value'] ) ) {
					return 'condition_' . $type;
				}
			}
		}//end foreach

		return '';
	}
}
