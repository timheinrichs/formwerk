<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Forms;

use Formwerk\Forms\Conditions;
use Formwerk\Forms\Routing;
use Formwerk\Forms\Schema;
use PHPUnit\Framework\TestCase;

final class RoutingTest extends TestCase {

	/**
	 * A contact form: topic, urgent, amount, a source (hidden) and a company field that is only
	 * shown for invoices.
	 */
	private static function fields(): array {
		return Schema::normalize(
			array(
				array(
					'id'      => 'topic',
					'type'    => 'select',
					'name'    => 'topic',
					'label'   => 'Topic',
					'options' => array( 'Invoice', 'Event', 'Other' ),
				),
				array(
					'id'      => 'urgent',
					'type'    => 'checkboxes',
					'name'    => 'urgent',
					'label'   => 'Urgent',
					'options' => array( 'Yes' ),
				),
				array(
					'id'    => 'amount',
					'type'  => 'number',
					'name'  => 'amount',
					'label' => 'Amount',
				),
				array(
					'id'         => 'company',
					'type'       => 'text',
					'name'       => 'company',
					'label'      => 'Company',
					'conditions' => array( 'rules' => array( self::rule( 'topic', 'is', 'Invoice' ) ) ),
				),
				array(
					'id'    => 'source',
					'type'  => 'hidden',
					'name'  => 'source',
					'label' => 'Source',
				),
				array(
					'id'    => 'intro',
					'type'  => 'heading',
					'label' => 'Intro',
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

	private static function route( string $to, array $rules, string $mode = 'all' ): array {
		return array(
			'to'         => $to,
			'conditions' => array(
				'mode'  => $mode,
				'rules' => $rules,
			),
		);
	}

	private static function is_email(): callable {
		return static fn( string $address ): bool => false !== filter_var( $address, FILTER_VALIDATE_EMAIL );
	}

	private static function mail( array $routes ): array {
		return array(
			'to'     => 'office@example.com',
			'routes' => $routes,
		);
	}

	private static function recipients( array $routes, array $values ): array {
		return Routing::recipients( self::mail( $routes ), self::fields(), $values, self::is_email() );
	}

	private static function routes(): array {
		return array(
			self::route( 'accounts@example.com', array( self::rule( 'topic', 'is', 'Invoice' ) ) ),
			self::route( 'Boss@example.com, accounts@example.com', array( self::rule( 'urgent', 'contains', 'Yes' ) ) ),
			self::route( 'big@example.com', array( self::rule( 'amount', 'greater', '1000' ) ) ),
		);
	}

	public function test_without_routes_the_fallback_receives_the_email(): void {
		$this->assertSame( array( 'office@example.com' ), self::recipients( array(), array( 'topic' => 'Invoice' ) ) );
	}

	public function test_only_the_route_that_applies_receives_the_email(): void {
		$this->assertSame( array( 'accounts@example.com' ), self::recipients( self::routes(), array( 'topic' => 'Invoice' ) ) );
		$this->assertSame( array( 'big@example.com' ), self::recipients( self::routes(), array( 'amount' => '1500' ) ) );
	}

	public function test_every_route_that_applies_receives_it_once(): void {
		$this->assertSame(
			array( 'accounts@example.com', 'Boss@example.com', 'big@example.com' ),
			self::recipients(
				self::routes(),
				array(
					'topic'  => 'Invoice',
					'urgent' => array( 'Yes' ),
					'amount' => '2000',
				)
			)
		);
	}

	public function test_the_fallback_receives_it_when_no_route_applies(): void {
		$this->assertSame(
			array( 'office@example.com' ),
			self::recipients(
				self::routes(),
				array(
					'topic'  => 'Event',
					'amount' => '20',
				)
			)
		);
	}

	public function test_any_mode_and_hidden_fields(): void {
		$routes = array(
			self::route(
				'press@example.com',
				array( self::rule( 'source', 'is', 'newsletter' ), self::rule( 'topic', 'is', 'Other' ) ),
				'any'
			),
		);

		$this->assertSame( array( 'press@example.com' ), self::recipients( $routes, array( 'source' => 'Newsletter' ) ) );
		$this->assertSame( array( 'press@example.com' ), self::recipients( $routes, array( 'topic' => 'Other' ) ) );
		$this->assertSame( array( 'office@example.com' ), self::recipients( $routes, array( 'topic' => 'Event' ) ) );
	}

	public function test_a_field_hidden_by_a_condition_counts_as_empty(): void {
		$routes = array( self::route( 'partners@example.com', array( self::rule( 'company', 'filled' ) ) ) );

		// The handler only passes the answers of shown fields; "company" is missing when the topic is not "Invoice".
		$this->assertSame( array( 'office@example.com' ), self::recipients( $routes, array( 'topic' => 'Event' ) ) );
		$this->assertSame(
			array( 'partners@example.com' ),
			self::recipients(
				$routes,
				array(
					'topic'   => 'Invoice',
					'company' => 'ACME',
				)
			)
		);
	}

	public function test_invalid_addresses_and_routes_without_rules_are_skipped(): void {
		$routes = array(
			self::route( 'not-an-address, team@example.com', array( self::rule( 'topic', 'filled' ) ) ),
			self::route( 'everyone@example.com', array() ),
		);

		$this->assertSame( array( 'team@example.com' ), self::recipients( $routes, array( 'topic' => 'Event' ) ) );
		$this->assertSame( array( 'office@example.com' ), self::recipients( $routes, array() ) );
	}

	public function test_a_route_with_only_invalid_addresses_falls_back(): void {
		$routes = array( self::route( 'nonsense', array( self::rule( 'topic', 'filled' ) ) ) );

		$this->assertSame( array( 'office@example.com' ), self::recipients( $routes, array( 'topic' => 'Event' ) ) );
	}

	public function test_clean_bounds_the_routes_and_drops_garbage(): void {
		$many = array_fill( 0, Routing::MAX_ROUTES + 5, self::route( ' a@example.com ', array( self::rule( 'Topic', 'is', 'Invoice' ) ) ) );
		$many = array_merge( array( 'nonsense', array( 'to' => array( 'x' ) ) ), $many );

		$clean = Routing::clean( $many );

		$this->assertCount( Routing::MAX_ROUTES, $clean );
		// Garbage stays as an empty routing, so the positions of the others do not move.
		$empty = array(
			'to'         => '',
			'conditions' => Conditions::none(),
		);
		$this->assertSame( $empty, $clean[0] );
		$this->assertSame( $empty, $clean[1] );
		$this->assertSame( 'a@example.com', $clean[2]['to'] );
		$this->assertSame( 'topic', $clean[2]['conditions']['rules'][0]['field'] );
		$this->assertSame( array(), Routing::clean( 'x' ) );
	}

	public function test_errors(): void {
		$routes = Routing::clean(
			array(
				self::route( '', array( self::rule( 'topic', 'filled' ) ) ),
				self::route( 'a@example.com, nope', array( self::rule( 'topic', 'filled' ) ) ),
				self::route( '{field:email}', array( self::rule( 'topic', 'filled' ) ) ),
				self::route( 'a@example.com', array() ),
				self::route( 'a@example.com', array( self::rule( 'gone', 'filled' ) ) ),
				self::route( 'a@example.com', array( self::rule( 'topic', 'is', 'Renamed' ) ) ),
				self::route( 'a@example.com', array( self::rule( 'intro', 'filled' ) ) ),
				self::route( 'a@example.com', array( self::rule( 'amount', 'greater', 'many' ) ) ),
				self::route( 'a@example.com', array( self::rule( 'urgent', 'is', 'Yes' ) ) ),
				self::route( 'a@example.com, b@example.com', array( self::rule( 'source', 'is', 'x' ) ) ),
			)
		);

		$errors = Routing::errors( $routes, self::fields(), self::is_email() );

		$this->assertSame(
			array(
				array( 0, 'route_to_required' ),
				array( 1, 'route_to_invalid' ),
				array( 2, 'route_to_placeholder' ),
				array( 3, 'route_conditions_required' ),
				array( 4, 'route_source' ),
				array( 5, 'route_option' ),
				array( 6, 'route_source' ),
				array( 7, 'route_number' ),
				array( 8, 'route_op' ),
			),
			array_map( static fn( array $error ): array => array( $error['route'], $error['code'] ), $errors )
		);
		$this->assertSame( 'mail.routes', $errors[0]['path'] );
	}

	public function test_a_routing_reports_a_problem_with_its_addresses_and_its_rules(): void {
		$routes = Routing::clean( array( self::route( '', array() ) ) );

		$this->assertSame(
			array( 'route_to_required', 'route_conditions_required' ),
			array_column( Routing::errors( $routes, self::fields(), self::is_email() ), 'code' )
		);
	}

	public function test_a_route_may_look_at_any_field_wherever_it_is(): void {
		// The last field with an answer is a fine source: the email goes out after the whole form.
		$routes = Routing::clean( array( self::route( 'a@example.com', array( self::rule( 'company', 'contains', 'acme' ) ) ) ) );

		$this->assertSame( array(), Routing::errors( $routes, self::fields(), self::is_email() ) );
	}

	public function test_line_cleans_and_bounds_like_saving(): void {
		$this->assertSame( 'a@example.com, b@example.com', Routing::line( " a@example.com,\nb@example.com " ) );
		$this->assertSame( 1000, mb_strlen( Routing::line( str_repeat( 'x', 1200 ) ) ) );
	}

	public function test_too_many(): void {
		$this->assertFalse( Routing::too_many( array_fill( 0, Routing::MAX_ROUTES, array() ) ) );
		$this->assertTrue( Routing::too_many( array_fill( 0, Routing::MAX_ROUTES + 1, array() ) ) );
		$this->assertFalse( Routing::too_many( 'x' ) );
	}

	public function test_holds_matches_visible(): void {
		$fields    = self::fields();
		$condition = Conditions::clean( array( 'rules' => array( self::rule( 'topic', 'is', 'Invoice' ) ) ) );

		$this->assertTrue( Conditions::holds( $condition, $fields, array( 'topic' => 'Invoice' ) ) );
		$this->assertFalse( Conditions::holds( $condition, $fields, array( 'topic' => 'Event' ) ) );
		$this->assertFalse( Conditions::holds( $condition, $fields, array() ) );
		$this->assertSame(
			Conditions::visible( $fields, array(), array( 'topic' => 'Invoice' ), false )['fields']['company'],
			Conditions::holds( $condition, $fields, array( 'topic' => 'Invoice' ) )
		);
	}
}
