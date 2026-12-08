<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Forms;

use Formwerk\Forms\Conditions;
use Formwerk\Forms\Schema;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ConditionsTest extends TestCase {

	/**
	 * A course form: course, days (only for the advanced course), topics, a consent and a heading.
	 *
	 * @param array<string, mixed> $days_if  Condition of the days field.
	 * @param array<string, mixed> $note_if  Condition of the heading at the end.
	 */
	private static function fields( array $days_if = array(), array $note_if = array() ): array {
		return Schema::normalize(
			array(
				array(
					'id'      => 'course',
					'type'    => 'select',
					'label'   => 'Course',
					'options' => array( 'Basic', 'Advanced' ),
				),
				array(
					'id'         => 'days',
					'type'       => 'number',
					'label'      => 'Days',
					'required'   => true,
					'conditions' => $days_if,
				),
				array(
					'id'      => 'topics',
					'type'    => 'checkboxes',
					'label'   => 'Topics',
					'options' => array( 'Light', 'Sound' ),
				),
				array(
					'id'    => 'ok',
					'type'  => 'consent',
					'label' => 'I agree',
				),
				array(
					'id'         => 'note',
					'type'       => 'heading',
					'label'      => 'Note',
					'conditions' => $note_if,
				),
			)
		)['fields'];
	}

	private static function rule( string $field, string $op, string $value = '' ): array {
		return array(
			'field' => $field,
			'op'    => $op,
			'value' => $value,
		);
	}

	public function test_clean_drops_unknown_rules_and_keeps_the_mode(): void {
		$clean = Conditions::clean(
			array(
				'mode'  => 'any',
				'rules' => array(
					self::rule( 'Course', 'is', ' Advanced ' ),
					self::rule( 'course', 'like', 'x' ),
					self::rule( '', 'is', 'x' ),
					self::rule( 'course', 'filled', 'ignored' ),
					'nonsense',
				),
			)
		);

		$this->assertSame(
			array(
				'mode'  => 'any',
				'rules' => array( self::rule( 'course', 'is', 'Advanced' ), self::rule( 'course', 'filled' ) ),
			),
			$clean
		);
		$this->assertSame( Conditions::none(), Conditions::clean( 'x' ) );
		$this->assertSame( 'all', Conditions::clean( array( 'mode' => 'other' ) )['mode'] );
	}

	public function test_schema_keeps_conditions_of_fields_and_steps(): void {
		$fields = self::fields( array( 'rules' => array( self::rule( 'course', 'is', 'Advanced' ) ) ) );
		$steps  = Schema::steps(
			array(
				array(
					'id'         => 'one',
					'conditions' => array( 'rules' => array( self::rule( 'course', 'filled' ) ) ),
				),
			)
		);

		$this->assertSame( 'Advanced', $fields[1]['conditions']['rules'][0]['value'] );
		$this->assertSame( Conditions::none(), $fields[0]['conditions'] );
		$this->assertSame( 'filled', $steps[0]['conditions']['rules'][0]['op'] );
	}

	/**
	 * @return array<string, array{0: string, 1: string, 2: mixed, 3: string, 4: bool}>
	 */
	public static function comparisons(): array {
		return array(
			'option is'                => array( 'is', 'select', 'Advanced', 'Advanced', true ),
			'option is exact'          => array( 'is', 'select', 'advanced', 'Advanced', false ),
			'option is not'            => array( 'is_not', 'select', 'Basic', 'Advanced', true ),
			'empty is not'             => array( 'is_not', 'select', '', 'Advanced', true ),
			'text is ignores case'     => array( 'is', 'text', ' Berlin ', 'berlin', true ),
			'text contains'            => array( 'contains', 'text', 'Hello World', 'world', true ),
			'text does not contain'    => array( 'contains', 'text', 'Hello', 'world', false ),
			'checkbox chosen'          => array( 'contains', 'checkboxes', array( 'Light', 'Sound' ), 'Sound', true ),
			'checkbox not chosen'      => array( 'contains', 'checkboxes', array( 'Light' ), 'Sound', false ),
			'consent checked'          => array( 'filled', 'consent', true, '', true ),
			'consent not checked'      => array( 'empty', 'consent', false, '', true ),
			'filled'                   => array( 'filled', 'text', 'x', '', true ),
			'empty'                    => array( 'empty', 'checkboxes', array(), '', true ),
			'number greater'           => array( 'greater', 'number', '10', '9', true ),
			'number greater by value'  => array( 'greater', 'number', '9', '10', false ),
			'number less with comma'   => array( 'less', 'number', '1,5', '2', true ),
			'number is'                => array( 'is', 'number', '2.0', '2', true ),
			'number not comparable'    => array( 'greater', 'number', 'abc', '2', false ),
			'empty number not greater' => array( 'greater', 'number', '', '-5', false ),
			'date after'               => array( 'greater', 'date', '2026-12-01', '2026-11-30', true ),
			'date before'              => array( 'less', 'date', '2026-12-01', '2026-11-30', false ),
			'time later'               => array( 'greater', 'time', '14:30', '09:00', true ),
			'time earlier'             => array( 'less', 'time', '08:59', '09:00', true ),
			'time is'                  => array( 'is', 'time', '09:00', '09:00', true ),
			'time not comparable'      => array( 'greater', 'time', '9 Uhr', '08:00', false ),
			'hidden is ignores case'   => array( 'is', 'hidden', 'Newsletter', 'newsletter', true ),
			'url contains'             => array( 'contains', 'url', 'https://example.com/kurs', 'example', true ),
		);
	}

	#[DataProvider( 'comparisons' )]
	public function test_comparisons( string $op, string $type, $answer, string $target, bool $expected ): void {
		$this->assertSame( $expected, Conditions::matches( $op, $type, $answer, $target ) );
	}

	public function test_all_and_any(): void {
		$rules  = array( self::rule( 'course', 'is', 'Advanced' ), self::rule( 'topics', 'contains', 'Sound' ) );
		$all    = self::fields( array(), array( 'rules' => $rules ) );
		$any    = self::fields(
			array(),
			array(
				'mode'  => 'any',
				'rules' => $rules,
			)
		);
		$values = array(
			'course' => 'Advanced',
			'topics' => array( 'Light' ),
		);

		$this->assertFalse( Conditions::visible( $all, array(), $values, false )['fields']['note'] );
		$this->assertTrue( Conditions::visible( $any, array(), $values, false )['fields']['note'] );
	}

	public function test_a_rule_on_a_hidden_field_sees_an_empty_answer(): void {
		$fields = self::fields(
			array( 'rules' => array( self::rule( 'course', 'is', 'Advanced' ) ) ),
			array( 'rules' => array( self::rule( 'days', 'filled' ) ) )
		);
		$values = array(
			'course' => 'Basic',
			'days'   => '3',
		);

		$visible = Conditions::visible( $fields, array(), $values, false )['fields'];

		$this->assertFalse( $visible['days'] );
		$this->assertFalse( $visible['note'] );
		$this->assertTrue( $visible['course'] );
	}

	public function test_a_hidden_step_hides_its_fields(): void {
		$steps  = Schema::steps(
			array(
				array( 'id' => 'one' ),
				array(
					'id'         => 'two',
					'conditions' => array( 'rules' => array( self::rule( 'course', 'is', 'Advanced' ) ) ),
				),
			)
		);
		$raw    = array_map(
			static fn( array $field ): array => array( 'step' => 'course' === $field['id'] ? 'one' : 'two' ) + $field,
			self::fields()
		);
		$fields = Schema::normalize( $raw, $steps )['fields'];
		$form   = array(
			'fields'   => $fields,
			'steps'    => $steps,
			'settings' => array( 'type' => 'steps' ),
		);

		$hidden = Conditions::visible( $fields, $steps, array( 'course' => 'Basic' ), true );
		$this->assertSame(
			array(
				'one' => true,
				'two' => false,
			),
			$hidden['steps']
		);
		$this->assertSame( array( 'course' ), array_column( Conditions::shown_fields( $form, array( 'course' => 'Basic' ) ), 'id' ) );
		$this->assertCount( 5, Conditions::shown_fields( $form, array( 'course' => 'Advanced' ) ) );

		// In a simple form the steps are only remembered and hide nothing.
		$form['settings']['type'] = 'simple';
		$this->assertCount( 5, Conditions::shown_fields( $form, array( 'course' => 'Basic' ) ) );
	}

	public function test_errors_for_rules_that_do_not_fit(): void {
		$codes = static function ( array $rule ): array {
			return array_column( Conditions::errors( self::fields( array( 'rules' => array( $rule ) ) ), array(), false ), 'code', 'field' );
		};

		$this->assertSame( array(), $codes( self::rule( 'course', 'is', 'Advanced' ) ) );
		$this->assertSame( array( 'days' => 'condition_source' ), $codes( self::rule( 'topics', 'filled' ) ) );
		$this->assertSame( array( 'days' => 'condition_source' ), $codes( self::rule( 'gone', 'filled' ) ) );
		$this->assertSame( array( 'days' => 'condition_source' ), $codes( self::rule( 'days', 'filled' ) ) );
		$this->assertSame( array( 'days' => 'condition_op' ), $codes( self::rule( 'course', 'greater', '1' ) ) );
		$this->assertSame( array( 'days' => 'condition_value' ), $codes( self::rule( 'course', 'is' ) ) );
		$this->assertSame( array( 'days' => 'condition_option' ), $codes( self::rule( 'course', 'is', 'Expert' ) ) );

		$number = static function ( array $rule ): array {
			$fields = self::fields( array(), array( 'rules' => array( $rule ) ) );
			return array_column( Conditions::errors( $fields, array(), false ), 'code', 'field' );
		};
		$this->assertSame( array( 'note' => 'condition_number' ), $number( self::rule( 'days', 'greater', '18 Jahre' ) ) );
		$this->assertSame( array( 'note' => 'condition_number' ), $number( self::rule( 'days', 'is', 'zwei' ) ) );
		$this->assertSame( array(), $number( self::rule( 'days', 'less', '2,5' ) ) );

		$heading = self::fields( array(), array( 'rules' => array( self::rule( 'ok', 'filled' ) ) ) );
		$this->assertSame( array(), Conditions::errors( $heading, array(), false ) );
	}

	public function test_errors_for_steps_look_at_earlier_steps_only(): void {
		$steps  = Schema::steps(
			array(
				array(
					'id'         => 'one',
					'conditions' => array( 'rules' => array( self::rule( 'course', 'filled' ) ) ),
				),
				array(
					'id'         => 'two',
					'conditions' => array( 'rules' => array( self::rule( 'course', 'filled' ) ) ),
				),
			)
		);
		$raw    = array_map(
			static fn( array $field ): array => array( 'step' => 'course' === $field['id'] ? 'one' : 'two' ) + $field,
			self::fields()
		);
		$fields = Schema::normalize( $raw, $steps )['fields'];

		$this->assertSame(
			array(
				array(
					'path' => 'steps',
					'step' => 'one',
					'code' => 'condition_source',
				),
			),
			Conditions::errors( $fields, $steps, true )
		);
		$this->assertSame( array(), Conditions::errors( $fields, $steps, false ) );
	}

	public function test_ops_for_types(): void {
		$this->assertSame( array(), Conditions::ops_for( 'heading' ) );
		$this->assertSame( array( 'filled', 'empty' ), Conditions::ops_for( 'consent' ) );
		$this->assertContains( 'greater', Conditions::ops_for( 'date' ) );
		$this->assertNotContains( 'greater', Conditions::ops_for( 'text' ) );
	}

	public function test_time_fields_compare_by_time(): void {
		$this->assertContains( 'greater', Conditions::ops_for( 'time' ) );
		$this->assertContains( 'contains', Conditions::ops_for( 'url' ) );
		$this->assertContains( 'is', Conditions::ops_for( 'hidden' ) );

		$fields = static function ( string $value ): array {
			return Schema::normalize(
				array(
					array(
						'id'    => 'start',
						'type'  => 'time',
						'label' => 'Start',
					),
					array(
						'id'         => 'note',
						'type'       => 'text',
						'label'      => 'Note',
						'conditions' => array( 'rules' => array( self::rule( 'start', 'greater', $value ) ) ),
					),
				)
			)['fields'];
		};
		$this->assertSame( array(), Conditions::errors( $fields( '12:00' ), array(), false ) );
		$this->assertSame( 'condition_time', Conditions::errors( $fields( 'noon' ), array(), false )[0]['code'] ?? null );
	}

	public function test_a_hidden_field_can_be_a_source(): void {
		$fields = Schema::normalize(
			array(
				array(
					'id'      => 'source',
					'type'    => 'hidden',
					'label'   => 'Source',
					'default' => 'newsletter',
				),
				array(
					'id'         => 'code',
					'type'       => 'text',
					'label'      => 'Code',
					'conditions' => array( 'rules' => array( self::rule( 'source', 'is', 'newsletter' ) ) ),
				),
			)
		)['fields'];

		$this->assertSame( array(), Conditions::errors( $fields, array(), false ) );
		$this->assertTrue( Conditions::visible( $fields, array(), array( 'source' => 'newsletter' ), false )['fields']['code'] );
		$this->assertFalse( Conditions::visible( $fields, array(), array( 'source' => 'website' ), false )['fields']['code'] );
	}

	public function test_a_hidden_field_is_a_source_wherever_it_is(): void {
		$fields = Schema::normalize(
			array(
				array(
					'id'         => 'code',
					'type'       => 'text',
					'label'      => 'Code',
					'conditions' => array( 'rules' => array( self::rule( 'source', 'is', 'newsletter' ) ) ),
				),
				array(
					'id'    => 'source',
					'type'  => 'hidden',
					'label' => 'Source',
				),
			)
		)['fields'];

		$this->assertSame( array(), Conditions::errors( $fields, array(), false ) );
		$this->assertTrue( Conditions::visible( $fields, array(), array( 'source' => 'newsletter' ), false )['fields']['code'] );
		$this->assertFalse( Conditions::visible( $fields, array(), array(), false )['fields']['code'] );
	}
}
